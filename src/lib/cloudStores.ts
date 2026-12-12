// The places a copy can be kept, each as a small adapter over the service's own web interface. The browser talks to
// them directly; this site has no server in between. Everything handed to them is already closed with the player's key.

/** Where the copies live; the player's own. */
export type Provider =
  | { kind: 'supabase'; url: string; key: string }
  | { kind: 'webdav'; url: string; user: string; pass: string }
  | { kind: 'firebase'; project: string; key: string }
  | { kind: 's3'; url: string; bucket: string; region: string; access: string; secret: string }
  | { kind: 'drive'; token: string; until: number; account?: string }
  | { kind: 'onedrive'; token: string; until: number; refresh: string; account?: string };

export type ProviderKind = Provider['kind'];

/** One stored copy as the place keeps it. */
export type Row = { rev: number; iv: string; data: string };
/** An HTTP-like answer: 0 when the place can't be reached (offline, or it doesn't allow this site). */
export type Reply = { status: number; row?: Row };
/** What every place can do with a copy named `id`. `put` with base 0 creates, with base>0 replaces that save only. */
export type Store = {
  get(id: string): Promise<Reply>;
  put(id: string, base: number, sealed: { iv: string; data: string }): Promise<Reply>;
  drop(id: string): Promise<Reply>;
};

/** The table a Supabase project needs once; shown to the player to paste into its SQL editor. */
export const SUPABASE_SETUP = `create table if not exists ficsit_backup (
  id text primary key,
  rev integer not null,
  iv text not null,
  data text not null
);
grant select, insert, update, delete on ficsit_backup to anon;
alter table ficsit_backup enable row level security;
drop policy if exists "ficsit_backup_all" on ficsit_backup;
create policy "ficsit_backup_all" on ficsit_backup for all to anon using (true) with check (true);`;

/** The rules a Firestore database needs once; the copies are closed, and their names can't be guessed. */
export const FIREBASE_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /ficsit_backup/{id} {
      allow read, write: if true;
    }
  }
}`;

const tryFetch = async (url: string, init: RequestInit = {}): Promise<Response | undefined> => {
  try {
    return await fetch(url, init);
  } catch {
    return undefined;
  }
};
const readJson = async (r: Response) => {
  try {
    return await r.json();
  } catch {
    return undefined;
  }
};
const readText = async (r: Response) => {
  try {
    return await r.text();
  } catch {
    return undefined;
  }
};
export const isRow = (v: unknown): v is Row =>
  !!v && typeof (v as Row).rev === 'number' && typeof (v as Row).iv === 'string' && typeof (v as Row).data === 'string';
const trim = (url: string) => url.trim().replace(/\/+$/, '');
const fileName = (id: string) => `ficsit-${id.slice(0, 24)}.json`;

function supabase(p: Extract<Provider, { kind: 'supabase' }>): Store {
  const table = `${trim(p.url)}/rest/v1/ficsit_backup`;
  // The legacy anon key is a JWT and goes in both headers; the new sb_publishable_ key isn't one, so only `apikey` takes it.
  const head: Record<string, string> = { apikey: p.key, 'content-type': 'application/json' };
  if (p.key.startsWith('eyJ')) head.authorization = `Bearer ${p.key}`;
  const asked = { ...head, prefer: 'return=representation' };
  // A 404 from the API means the table isn't there (an empty result is a 200), so it reads as "not set up".
  const status = (r: Response) => (r.status === 404 ? 501 : r.status);
  const rowsOf = async (r: Response | undefined, empty: number): Promise<Reply> => {
    if (!r) return { status: 0 };
    if (!r.ok) return { status: status(r) };
    const row = (await readJson(r))?.[0];
    return isRow(row) ? { status: 200, row } : { status: empty };
  };
  return {
    get: async (id) => rowsOf(await tryFetch(`${table}?id=eq.${id}&select=rev,iv,data`, { headers: head }), 404),
    // A taken id answers 409 on its own; a replace that matches no row means another device saved in between.
    put: async (id, base, sealed) =>
      base === 0
        ? rowsOf(await tryFetch(table, { method: 'POST', headers: asked, body: JSON.stringify({ id, rev: 1, ...sealed }) }), 409)
        : rowsOf(
            await tryFetch(`${table}?id=eq.${id}&rev=eq.${base}`, {
              method: 'PATCH',
              headers: asked,
              body: JSON.stringify({ rev: base + 1, ...sealed }),
            }),
            409,
          ),
    drop: async (id) => {
      const r = await tryFetch(`${table}?id=eq.${id}`, { method: 'DELETE', headers: head });
      return { status: !r ? 0 : r.ok ? 204 : status(r) };
    },
  };
}

/** A place that keeps a file per copy. `when`: 'new' fails if the file exists; a tag replaces only that version; none replaces. */
type Files = {
  read(id: string): Promise<{ status: number; text?: string; tag?: string }>;
  write(id: string, body: string, when: 'new' | string | undefined): Promise<number>;
  remove(id: string): Promise<number>;
};

function filesStore(f: Files): Store {
  const read = async (id: string): Promise<Reply & { tag?: string }> => {
    const r = await f.read(id);
    if (r.status !== 200) return { status: r.status };
    try {
      const row = JSON.parse(r.text ?? '');
      return isRow(row) ? { status: 200, row, tag: r.tag } : { status: 500 };
    } catch {
      return { status: 500 };
    }
  };
  // 412: the file exists (a first save found someone else's) or is not the version this device saw.
  const write = async (id: string, row: Row, when: 'new' | string | undefined): Promise<Reply> => {
    const s = await f.write(id, JSON.stringify(row), when);
    return s === 0 ? { status: 0 } : s >= 200 && s < 300 ? { status: 200, row } : { status: s === 412 ? 409 : s };
  };
  return {
    get: async (id) => {
      const { tag: _, ...r } = await read(id);
      return r;
    },
    // shortcut: where a place can't test-and-replace in one step (no tag), a replace reads first; two devices saving in the
    // same instant can both pass. Fine for one player's own devices.
    put: async (id, base, sealed) => {
      if (base === 0) {
        // Look first: a server that ignores "only if new" (some S3-compatible ones, simple WebDAV) would write over it.
        const there = await f.read(id);
        if (there.status !== 404) return { status: there.status === 200 ? 409 : there.status };
        return write(id, { rev: 1, ...sealed }, 'new');
      }
      const now = await read(id);
      if (now.status !== 200) return { status: now.status };
      return now.row!.rev === base ? write(id, { rev: base + 1, ...sealed }, now.tag) : { status: 409 };
    },
    drop: async (id) => {
      const s = await f.remove(id);
      return { status: s === 0 ? 0 : s === 404 || (s >= 200 && s < 300) ? 204 : s };
    },
  };
}

function webdav(p: Extract<Provider, { kind: 'webdav' }>): Store {
  const file = (id: string) => `${trim(p.url)}/${fileName(id)}`;
  const auth: Record<string, string> = p.user
    ? { authorization: `Basic ${btoa(String.fromCharCode(...new TextEncoder().encode(`${p.user}:${p.pass}`)))}` }
    : {};
  return filesStore({
    read: async (id) => {
      const r = await tryFetch(file(id), { headers: auth });
      return !r ? { status: 0 } : { status: r.status, text: r.ok ? await readText(r) : undefined, tag: r.headers.get('etag') ?? undefined };
    },
    write: async (id, body, when) => {
      const cond: Record<string, string> = when === 'new' ? { 'if-none-match': '*' } : when ? { 'if-match': when } : {};
      const r = await tryFetch(file(id), { method: 'PUT', headers: { ...auth, 'content-type': 'application/json', ...cond }, body });
      return r ? r.status : 0;
    },
    remove: async (id) => (await tryFetch(file(id), { method: 'DELETE', headers: auth }))?.status ?? 0,
  });
}

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha256 = async (text: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const hmac = async (key: ArrayBuffer | Uint8Array, text: string) =>
  crypto.subtle.sign(
    'HMAC',
    await crypto.subtle.importKey('raw', key as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
    new TextEncoder().encode(text),
  );

/** AWS signature version 4 for one request; `headers` are the ones to sign (host included), `date` like 20130524T000000Z. */
export async function signV4(o: {
  method: string;
  path: string;
  headers: Record<string, string>;
  payload: string;
  date: string;
  region: string;
  access: string;
  secret: string;
}): Promise<string> {
  const names = Object.keys(o.headers)
    .map((k) => k.toLowerCase())
    .sort();
  const lower = Object.fromEntries(Object.entries(o.headers).map(([k, v]) => [k.toLowerCase(), v.trim()]));
  const signed = names.join(';');
  const canonical = [
    o.method,
    o.path,
    '',
    ...names.map((n) => `${n}:${lower[n]}`),
    '',
    signed,
    lower['x-amz-content-sha256'] ?? (await sha256(o.payload)),
  ].join('\n');
  const day = o.date.slice(0, 8);
  const scope = `${day}/${o.region}/s3/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', o.date, scope, await sha256(canonical)].join('\n');
  let k = await hmac(new TextEncoder().encode(`AWS4${o.secret}`), day);
  for (const part of [o.region, 's3', 'aws4_request']) k = await hmac(k, part);
  return `AWS4-HMAC-SHA256 Credential=${o.access}/${scope}, SignedHeaders=${signed}, Signature=${hex(await hmac(k, toSign))}`;
}

function s3(p: Extract<Provider, { kind: 's3' }>): Store {
  const base = new URL(trim(p.url));
  const call = async (method: string, id: string, body?: string, extra: Record<string, string> = {}) => {
    const path = `${base.pathname.replace(/\/$/, '')}/${encodeURIComponent(p.bucket)}/${fileName(id)}`;
    const date = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
    const payload = await sha256(body ?? '');
    const signedHeaders = { host: base.host, 'x-amz-content-sha256': payload, 'x-amz-date': date };
    const authorization = await signV4({
      method,
      path,
      headers: signedHeaders,
      payload: body ?? '',
      date,
      region: p.region,
      access: p.access,
      secret: p.secret,
    });
    return tryFetch(`${base.origin}${path}`, {
      method,
      headers: { 'x-amz-content-sha256': payload, 'x-amz-date': date, authorization, ...extra },
      body,
    });
  };
  return filesStore({
    read: async (id) => {
      const r = await call('GET', id);
      return !r ? { status: 0 } : { status: r.status, text: r.ok ? await readText(r) : undefined, tag: r.headers.get('etag') ?? undefined };
    },
    write: async (id, body, when) => {
      const cond: Record<string, string> = when === 'new' ? { 'if-none-match': '*' } : when ? { 'if-match': when } : {};
      return (await call('PUT', id, body, { 'content-type': 'application/json', ...cond }))?.status ?? 0;
    },
    remove: async (id) => (await call('DELETE', id))?.status ?? 0,
  });
}

function firebase(p: Extract<Provider, { kind: 'firebase' }>): Store {
  const root = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(p.project)}/databases/(default)/documents/ficsit_backup`;
  const doc = (id: string, query = '') => `${root}/${id}?key=${encodeURIComponent(p.key)}${query}`;
  const fields = (row: Row) => ({
    fields: { rev: { integerValue: String(row.rev) }, iv: { stringValue: row.iv }, data: { stringValue: row.data } },
  });
  const rowOf = (d: { fields?: Record<string, { integerValue?: string; stringValue?: string }> }): Row | undefined => {
    const row = { rev: Number(d?.fields?.rev?.integerValue), iv: d?.fields?.iv?.stringValue, data: d?.fields?.data?.stringValue };
    return isRow(row) ? row : undefined;
  };
  // What the service says in words: a missing database reads as "not set up", a failed condition as "someone saved first".
  const statusOf = async (r: Response): Promise<number> => {
    const e = (await readJson(r))?.error as { status?: string; message?: string } | undefined;
    const said = `${e?.status ?? ''} ${e?.message ?? ''}`;
    if (r.status === 404) return /database/i.test(said) && !/document/i.test(said) ? 501 : 404;
    // A new project has no database, or only the locked default rules: that is the setup step, not a wrong key.
    if (/SERVICE_DISABLED|has not been used|is disabled|Missing or insufficient permissions|security rules/i.test(said)) return 501;
    if (r.status === 400 && /API key/i.test(said)) return 401;
    if (r.status === 409 || /ALREADY_EXISTS|ABORTED|FAILED_PRECONDITION/.test(said)) return 409;
    if (r.status === 400 && /too large|exceeds|maximum/i.test(said)) return 413;
    return r.status;
  };
  const read = async (id: string): Promise<Reply & { time?: string }> => {
    const r = await tryFetch(doc(id));
    if (!r) return { status: 0 };
    if (!r.ok) return { status: await statusOf(r) };
    const d = await readJson(r);
    const row = rowOf(d);
    return row ? { status: 200, row, time: d.updateTime } : { status: 500 };
  };
  const write = async (id: string, row: Row, query: string): Promise<Reply> => {
    const r = await tryFetch(doc(id, query), {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(fields(row)),
    });
    return !r ? { status: 0 } : r.ok ? { status: 200, row } : { status: await statusOf(r) };
  };
  // A replace goes through a commit: its "only if last changed at" travels in the body, where the time is read exactly
  // (as a query it was read as zero by Google's own emulator, and every replace was refused).
  const replace = async (id: string, row: Row, updateTime: string): Promise<Reply> => {
    const docs = `projects/${encodeURIComponent(p.project)}/databases/(default)/documents`;
    const r = await tryFetch(`https://firestore.googleapis.com/v1/${docs}:commit?key=${encodeURIComponent(p.key)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        writes: [{ update: { name: `${docs}/ficsit_backup/${id}`, ...fields(row) }, currentDocument: { updateTime } }],
      }),
    });
    return !r ? { status: 0 } : r.ok ? { status: 200, row } : { status: await statusOf(r) };
  };
  return {
    get: async (id) => {
      const { time: _, ...r } = await read(id);
      return r;
    },
    put: async (id, base, sealed) => {
      if (base === 0) return write(id, { rev: 1, ...sealed }, '&currentDocument.exists=false');
      const now = await read(id);
      if (now.status !== 200) return { status: now.status };
      // The write is refused if the document changed after it was read, so two devices can't both pass.
      return now.row!.rev === base ? replace(id, { rev: base + 1, ...sealed }, now.time ?? '') : { status: 409 };
    },
    drop: async (id) => {
      const r = await tryFetch(doc(id), { method: 'DELETE' });
      return { status: !r ? 0 : r.ok || r.status === 404 ? 204 : await statusOf(r) };
    },
  };
}

const DRIVE = 'https://www.googleapis.com';

function drive(p: Extract<Provider, { kind: 'drive' }>): Store {
  const head = { authorization: `Bearer ${p.token}` };
  // Files in the app's own hidden folder: nothing in the player's Drive shows them, and nothing else can see them.
  const find = async (id: string): Promise<{ status: number; file?: string }> => {
    const q = encodeURIComponent(`name='${fileName(id)}' and trashed=false`);
    const r = await tryFetch(`${DRIVE}/drive/v3/files?spaces=appDataFolder&pageSize=1&fields=files(id)&q=${q}`, { headers: head });
    if (!r) return { status: 0 };
    if (!r.ok) return { status: r.status };
    const file = (await readJson(r))?.files?.[0]?.id;
    return typeof file === 'string' ? { status: 200, file } : { status: 404 };
  };
  return filesStore({
    read: async (id) => {
      const f = await find(id);
      if (f.status !== 200) return { status: f.status };
      const r = await tryFetch(`${DRIVE}/drive/v3/files/${f.file}?alt=media`, { headers: head });
      return !r ? { status: 0 } : { status: r.status, text: r.ok ? await readText(r) : undefined };
    },
    // shortcut: Drive has no "create only if missing", so a first save looks first; two devices creating at once can make two files.
    write: async (id, body, when) => {
      const f = await find(id);
      if (f.status === 0 || (f.status !== 200 && f.status !== 404)) return f.status;
      if (when === 'new') {
        if (f.status === 200) return 412;
        const mark = 'ficsit-boundary';
        const meta = JSON.stringify({ name: fileName(id), parents: ['appDataFolder'] });
        const multi = `--${mark}\r\nContent-Type: application/json\r\n\r\n${meta}\r\n--${mark}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${mark}--`;
        const r = await tryFetch(`${DRIVE}/upload/drive/v3/files?uploadType=multipart`, {
          method: 'POST',
          headers: { ...head, 'content-type': `multipart/related; boundary=${mark}` },
          body: multi,
        });
        return r ? r.status : 0;
      }
      if (f.status === 404) return 404;
      const r = await tryFetch(`${DRIVE}/upload/drive/v3/files/${f.file}?uploadType=media`, {
        method: 'PATCH',
        headers: { ...head, 'content-type': 'application/json' },
        body,
      });
      return r ? r.status : 0;
    },
    remove: async (id) => {
      const f = await find(id);
      if (f.status !== 200) return f.status;
      return (await tryFetch(`${DRIVE}/drive/v3/files/${f.file}`, { method: 'DELETE', headers: head }))?.status ?? 0;
    },
  });
}

const GRAPH = 'https://graph.microsoft.com/v1.0/me/drive/special/approot:/';

function onedrive(p: Extract<Provider, { kind: 'onedrive' }>): Store {
  const head = { authorization: `Bearer ${p.token}` };
  return filesStore({
    read: async (id) => {
      let r = await tryFetch(`${GRAPH}${fileName(id)}:/content`, { headers: head });
      if (!r) {
        // /content answers with a redirect, which a browser may refuse across sites: the file's own download link does not need it.
        const meta = await tryFetch(`${GRAPH}${fileName(id)}`, { headers: head });
        if (!meta) return { status: 0 };
        if (!meta.ok) return { status: meta.status };
        const link = (await readJson(meta))?.['@microsoft.graph.downloadUrl'];
        r = typeof link === 'string' ? await tryFetch(link) : undefined;
        if (!r) return { status: 0 };
      }
      return { status: r.status, text: r.ok ? await readText(r) : undefined };
    },
    write: async (id, body, when) => {
      const fail = when === 'new' ? '?@microsoft.graph.conflictBehavior=fail' : '';
      const r = await tryFetch(`${GRAPH}${fileName(id)}:/content${fail}`, {
        method: 'PUT',
        headers: { ...head, 'content-type': 'application/json' },
        body,
      });
      return r ? r.status : 0;
    },
    remove: async (id) => (await tryFetch(`${GRAPH}${fileName(id)}`, { method: 'DELETE', headers: head }))?.status ?? 0,
  });
}

/** The place a provider setting points at. */
export function storeOf(p: Provider): Store {
  switch (p.kind) {
    case 'supabase':
      return supabase(p);
    case 'webdav':
      return webdav(p);
    case 'firebase':
      return firebase(p);
    case 's3':
      return s3(p);
    case 'drive':
      return drive(p);
    case 'onedrive':
      return onedrive(p);
  }
}

const web = (v: unknown) => typeof v === 'string' && /^https?:\/\/[^\s/]+/i.test(v.trim());
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** A provider setting as typed or stored; undefined when it is missing a part. */
export function cleanProvider(v: unknown): Provider | undefined {
  const p = v as Record<string, unknown> | null;
  if (!p || typeof p !== 'object') return undefined;
  if (p.kind === 'firebase')
    return /^[a-z0-9][a-z0-9-]{2,}$/i.test(text(p.project)) && text(p.key)
      ? { kind: 'firebase', project: text(p.project), key: text(p.key) }
      : undefined;
  if (p.kind === 'drive' || p.kind === 'onedrive') {
    if (!text(p.token) || !Number.isFinite(p.until)) return undefined;
    const base = { token: text(p.token), until: Number(p.until), ...(text(p.account) ? { account: text(p.account).slice(0, 120) } : {}) };
    if (p.kind === 'drive') return { kind: 'drive', ...base };
    return { kind: 'onedrive', ...base, refresh: text(p.refresh) };
  }
  if (!web(p.url)) return undefined;
  const url = text(p.url);
  if (p.kind === 'supabase') return text(p.key) ? { kind: 'supabase', url, key: text(p.key) } : undefined;
  if (p.kind === 'webdav')
    return { kind: 'webdav', url, user: typeof p.user === 'string' ? p.user : '', pass: typeof p.pass === 'string' ? p.pass : '' };
  if (p.kind === 's3')
    return text(p.bucket) && text(p.region) && text(p.access) && text(p.secret)
      ? { kind: 's3', url, bucket: text(p.bucket), region: text(p.region), access: text(p.access), secret: text(p.secret) }
      : undefined;
  return undefined;
}
