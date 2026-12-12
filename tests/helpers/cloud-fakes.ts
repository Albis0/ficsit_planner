// Small in-memory versions of the places a copy can go: just what the app asks of them, answered like the real ones.
import type { Provider } from '../../src/lib/cloudStores';

export const realFetch = globalThis.fetch;
export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const empty = (status: number) => new Response('', { status });
const put = (f: (url: string, init: RequestInit) => Promise<Response> | Response) => {
  globalThis.fetch = (async (input: string, init: RequestInit = {}) => f(String(input), init)) as unknown as typeof fetch;
};
const headersOf = (init: RequestInit) =>
  Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));

export function fakeSupabase(opts: { table?: boolean; key?: string } = {}) {
  const rows = new Map<string, { id: string; rev: number; iv: string; data: string }>();
  put((input, init) => {
    const url = new URL(input);
    if (opts.key && headersOf(init).apikey !== opts.key) return json({}, 401);
    if (opts.table === false) return json({ code: 'PGRST205' }, 404);
    const id = url.searchParams.get('id')?.replace('eq.', '');
    const rev = url.searchParams.get('rev')?.replace('eq.', '');
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    if (!init.method || init.method === 'GET') return json(id && rows.has(id) ? [rows.get(id)] : []);
    if (init.method === 'POST') {
      if (rows.has(body.id)) return json({ code: '23505' }, 409);
      rows.set(body.id, body);
      return json([body], 201);
    }
    if (init.method === 'PATCH') {
      const row = id ? rows.get(id) : undefined;
      if (!row || row.rev !== Number(rev)) return json([]);
      Object.assign(row, body);
      return json([row]);
    }
    if (id) rows.delete(id);
    return new Response(null, { status: 204 });
  });
  return rows;
}

/** A WebDAV folder; answers 412 to If-None-Match on a file that exists and, when `etags`, to an If-Match that isn't the file's. */
/** `lax`: a server that ignores "only if new" and "only if this version", as simple ones do. */
export function fakeDav(opts: { etags?: boolean; lax?: boolean } = {}) {
  const files = new Map<string, { text: string; tag: number }>();
  put((input, init) => {
    const h = headersOf(init);
    if (!h.authorization?.startsWith('Basic ')) return empty(401);
    const m = init.method ?? 'GET';
    const f = files.get(input);
    if (m === 'GET') return f ? new Response(f.text, { headers: opts.etags ? { etag: `"${f.tag}"` } : {} }) : empty(404);
    if (m === 'PUT') {
      if (!opts.lax && h['if-none-match'] === '*' && f) return empty(412);
      if (!opts.lax && h['if-match'] && f && h['if-match'] !== `"${f.tag}"`) return empty(412);
      files.set(input, { text: String(init.body), tag: (f?.tag ?? 0) + 1 });
      return empty(201);
    }
    files.delete(input);
    return empty(204);
  });
  return files;
}

type Fields = Record<string, { integerValue?: string; stringValue?: string }>;
export function fakeFirestore(opts: { database?: boolean } = {}) {
  const docs = new Map<string, { fields: Fields; time: number }>();
  put((input, init) => {
    const url = new URL(input);
    if (opts.database === false)
      return json({ error: { status: 'NOT_FOUND', message: 'The database (default) does not exist for project p' } }, 404);
    // A commit: one write with its own precondition in the body.
    if (url.pathname.endsWith(':commit')) {
      const w = JSON.parse(String(init.body)).writes[0];
      const at = String(w.update.name).split('/').pop()!;
      const cur = docs.get(at);
      if (!cur || String(cur.time) !== w.currentDocument?.updateTime)
        return json({ error: { status: 'FAILED_PRECONDITION', message: 'changed' } }, 400);
      docs.set(at, { fields: w.update.fields, time: cur.time + 1 });
      return json({ writeResults: [{}] });
    }
    const id = url.pathname.split('/').pop()!;
    const d = docs.get(id);
    const m = init.method ?? 'GET';
    if (m === 'GET')
      return d
        ? json({ fields: d.fields, updateTime: String(d.time) })
        : json({ error: { status: 'NOT_FOUND', message: 'Document "x" not found.' } }, 404);
    if (m === 'DELETE') {
      docs.delete(id);
      return json({});
    }
    if (url.searchParams.get('currentDocument.exists') === 'false' && d)
      return json({ error: { status: 'ALREADY_EXISTS', message: 'exists' } }, 409);
    const want = url.searchParams.get('currentDocument.updateTime');
    if (want && (!d || want !== String(d.time))) return json({ error: { status: 'FAILED_PRECONDITION', message: 'changed' } }, 400);
    docs.set(id, { fields: JSON.parse(String(init.body)).fields, time: (d?.time ?? 0) + 1 });
    return json({});
  });
  return docs;
}

export function fakeDrive(opts: { token?: string } = {}) {
  const files = new Map<string, string>();
  const ids = new Map<string, string>();
  put((input, init) => {
    const url = new URL(input);
    if (opts.token && headersOf(init).authorization !== `Bearer ${opts.token}`) return empty(401);
    const m = init.method ?? 'GET';
    const file = url.pathname.split('/').pop()!;
    if (url.pathname === '/drive/v3/files' && m === 'GET') {
      const name = /name='([^']+)'/.exec(url.searchParams.get('q') ?? '')?.[1];
      const id = name ? ids.get(name) : undefined;
      return json({ files: id ? [{ id }] : [] });
    }
    if (url.pathname === '/upload/drive/v3/files' && m === 'POST') {
      const [meta, content] = [...String(init.body).matchAll(/Content-Type: application\/json\r\n\r\n([^\r]*)\r\n/g)].map((x) => x[1]);
      const name = JSON.parse(meta).name;
      ids.set(name, `id-${name}`);
      files.set(`id-${name}`, content);
      return json({ id: `id-${name}` });
    }
    if (m === 'GET') return files.has(file) ? new Response(files.get(file)) : empty(404);
    if (m === 'PATCH') {
      files.set(file, String(init.body));
      return json({});
    }
    files.delete(file);
    for (const [n, i] of ids) if (i === file) ids.delete(n);
    return empty(204);
  });
  return files;
}

/** `refuseRedirect`: the content address can't be read across sites; only the file's download link works. */
export function fakeOneDrive(opts: { token?: string; refuseRedirect?: boolean } = {}) {
  const files = new Map<string, string>();
  put((input, init) => {
    const link = /^https:\/\/dl\.example\/(.+)$/.exec(input)?.[1];
    if (link) return files.has(link) ? new Response(files.get(link)) : empty(404);
    if (opts.token && headersOf(init).authorization !== `Bearer ${opts.token}`) return empty(401);
    const m = init.method ?? 'GET';
    const name = /approot:\/(ficsit-[^:?]+)/.exec(input)?.[1] ?? '';
    if (m === 'GET' && opts.refuseRedirect) {
      if (input.includes(':/content')) throw new TypeError('blocked');
      return files.has(name) ? json({ '@microsoft.graph.downloadUrl': `https://dl.example/${name}` }) : empty(404);
    }
    if (m === 'GET') return files.has(name) ? new Response(files.get(name)) : empty(404);
    if (m === 'PUT') {
      if (input.includes('conflictBehavior=fail') && files.has(name)) return empty(409);
      files.set(name, String(init.body));
      return empty(201);
    }
    files.delete(name);
    return empty(204);
  });
  return files;
}

/** An S3 bucket: PUT with If-None-Match: * fails on a file that exists, If-Match on one that isn't the file's version. */
export function fakeS3() {
  const files = new Map<string, { text: string; tag: number }>();
  put((input, init) => {
    const h = headersOf(init);
    if (
      !/^AWS4-HMAC-SHA256 Credential=AK\/\d{8}\/eu-west-1\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/.test(
        h.authorization ?? '',
      )
    )
      return empty(403);
    const m = init.method ?? 'GET';
    const f = files.get(input);
    if (m === 'GET') return f ? new Response(f.text, { headers: { etag: `"${f.tag}"` } }) : empty(404);
    if (m === 'PUT') {
      if (h['if-none-match'] === '*' && f) return empty(412);
      if (h['if-match'] && f && h['if-match'] !== `"${f.tag}"`) return empty(412);
      files.set(input, { text: String(init.body), tag: (f?.tag ?? 0) + 1 });
      return empty(200);
    }
    files.delete(input);
    return empty(204);
  });
  return files;
}

export const SUPA: Provider = { kind: 'supabase', url: 'https://abc.supabase.co/', key: 'anon' };
export const DAV: Provider = { kind: 'webdav', url: 'https://cloud.example.com/dav/', user: 'me', pass: 'pw' };
export const FIRE: Provider = { kind: 'firebase', project: 'my-project', key: 'AIza' };
export const S3: Provider = {
  kind: 's3',
  url: 'https://s3.eu-west-1.amazonaws.com',
  bucket: 'b',
  region: 'eu-west-1',
  access: 'AK',
  secret: 'SK',
};
export const DRIVE: Provider = { kind: 'drive', token: 'tok', until: Date.now() + 3_600_000, account: 'a@b.c' };
export const ONE: Provider = { kind: 'onedrive', token: 'tok', until: Date.now() + 3_600_000, refresh: 'r', account: 'a@b.c' };
