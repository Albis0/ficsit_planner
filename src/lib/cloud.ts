// A copy of every world, kept in a place the player owns: their own Drive, OneDrive, Supabase, Firebase, WebDAV folder or
// S3 bucket. The site has no server for this and sees none of it: the browser talks to that place directly. Each copy is
// closed on this device with a key made from a code the player writes down, so the place stores bytes nobody there can
// read. There is no account here: lose the code and the copies are out of reach.
import { useStore, cleanParked, worldOf, type ParkedWorld } from '../store';
import { FILE_VERSION, hasPlans } from './backup';
import { googleSignIn, microsoftRenew, microsoftSignIn, type SignInFail } from './cloudAuth';
import { cleanProvider, type Provider, storeOf } from './cloudStores';
import { readCapped } from './capped';
import { merge3 } from './merge';
import { fromBase64Url, toBase64Url } from './share';

export { cleanProvider, FIREBASE_RULES, type Provider, type Store, storeOf, SUPABASE_SETUP } from './cloudStores';

/** What a copy may unpack to; the same copy is a few times smaller packed. */
const MAX_UNPACKED = 12_000_000;
const STATE_KEY = 'ficsit-cloud';
/** No I, L, O or U: they read as other characters when written down. */
const DIGITS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const LENGTH = 24;
/** A world is sent this long after the last change anywhere. */
export const SEND_AFTER = 5000;
/** Other devices' changes are looked for this often. */
export const PULL_EVERY = 60_000;
const WORLD_KIND = 'ficsit-planner-world';
const LIST_KIND = 'ficsit-planner-cloud';

/** 24 random characters (120 bits) in groups of four: ABCD-EFGH-… */
export function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(LENGTH));
  const raw = [...bytes].map((b) => DIGITS[b % 32]).join('');
  return raw.match(/.{4}/g)!.join('-');
}

/** What was typed, in the form the key is made from; undefined when it can't be a code. */
export function cleanCode(text: string): string | undefined {
  const raw = text
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  return raw.length === LENGTH && [...raw].every((c) => DIGITS.includes(c)) ? raw.match(/.{4}/g)!.join('-') : undefined;
}

const sha = async (text: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

/** A copy's name in the place and the key that closes it; both come from the code (and the world's id) and nothing else. */
export async function derive(code: string, world?: string): Promise<{ id: string; key: CryptoKey }> {
  const id = hex(await sha(`ficsit-cloud-id|${code}${world ? `|${world}` : ''}`));
  const key = await crypto.subtle.importKey('raw', await sha(`ficsit-cloud-key|${code}`), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { id, key };
}

const through = (bytes: Uint8Array, stream: CompressionStream | DecompressionStream, max: number) =>
  readCapped(new Blob([bytes as BlobPart]).stream().pipeThrough(stream), max);

/** The file packed small and closed with the key. */
export async function seal(file: unknown, key: CryptoKey): Promise<{ iv: string; data: string }> {
  const packed = await through(new TextEncoder().encode(JSON.stringify(file)), new CompressionStream('deflate-raw'), MAX_UNPACKED);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const closed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, packed as BufferSource));
  return { iv: toBase64Url(iv), data: toBase64Url(closed) };
}

/** The file back; throws when the key is wrong or the bytes were touched. */
export async function open(sealed: { iv: string; data: string }, key: CryptoKey): Promise<unknown> {
  const packed = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64Url(sealed.iv) as BufferSource },
      key,
      fromBase64Url(sealed.data) as BufferSource,
    ),
  );
  return JSON.parse(new TextDecoder().decode(await through(packed, new DecompressionStream('deflate-raw'), MAX_UNPACKED)));
}

/**
 * What this device knows about one world's copy. `rev` is the save it last saw (0 before the first), `at` and `size` that
 * save's time and bytes, `hash` the world as it was then, and `changed` when the world last differed from that.
 */
export type WorldRec = { auto: boolean; rev: number; at: number; size: number; hash?: string; changed: number };
/** What this device remembers: where, the code, and the copy of each world. */
/** `manual`: nothing goes by itself; only the Send now button sends. */
export type CloudState = { provider: Provider; code: string; worlds: Record<string, WorldRec>; manual?: boolean };
/** A world as the list in the place says it is. */
export type Remote = { name: string; at: number; size: number };

/**
 * `offline`: not reachable, or the place doesn't allow this site (CORS). `denied`: wrong key or password, or a sign-in that
 * has run out. `setup`: the table or rules aren't made yet. `none`: nothing there. `behind`: the place holds a newer save
 * than this device last saw. `big`: the place refused the size. `wrong`: not a code, or the code doesn't open the copy.
 * `many`: this device has no room for another world.
 */
export type CloudFail =
  | 'offline'
  | 'busy'
  | 'big'
  | 'full'
  | 'none'
  | 'behind'
  | 'wrong'
  | 'denied'
  | 'setup'
  | 'many'
  | 'insecure'
  | 'exists';

// Sealing needs the browser's crypto, which a plain-http page (not localhost) doesn't get.
const sealable = () => !!globalThis.crypto?.subtle;

const failOf = (status: number): CloudFail =>
  status === 429
    ? 'busy'
    : status === 413
      ? 'big'
      : status === 507
        ? 'full'
        : status === 404
          ? 'none'
          : status === 409
            ? 'behind'
            : status === 501
              ? 'setup'
              : status === 401 || status === 403
                ? 'denied'
                : 'offline';

const blankRec = (): WorldRec => ({ auto: true, rev: 0, at: 0, size: 0, changed: 0 });

// What this device remembers, read once; `undefined` until read, `null` when nothing is connected.
let cache: CloudState | null | undefined;

function readState(): CloudState | null {
  try {
    const s = JSON.parse(localStorage.getItem(STATE_KEY) ?? 'null');
    const code = typeof s?.code === 'string' ? cleanCode(s.code) : undefined;
    const provider = cleanProvider(s?.provider);
    if (!code || !provider) return null;
    const worlds: Record<string, WorldRec> = {};
    for (const [id, r] of Object.entries((s.worlds ?? {}) as Record<string, Partial<WorldRec>>)) {
      worlds[id] = {
        auto: r?.auto !== false,
        rev: Number.isInteger(r?.rev) && r.rev! >= 0 ? r.rev! : 0,
        at: Number(r?.at) || 0,
        size: Number(r?.size) || 0,
        changed: Number(r?.changed) || 0,
        ...(typeof r?.hash === 'string' ? { hash: r.hash } : {}),
      };
    }
    return { provider, code, worlds, ...(s.manual === true ? { manual: true } : {}) };
  } catch {
    return null;
  }
}

export function cloudState(): CloudState | undefined {
  if (cache === undefined) cache = readState();
  return cache ?? undefined;
}

/** What the screen shows besides the saved state: what is going on, what went wrong, and what the place lists. */
export type CloudView = {
  state?: CloudState;
  /** Worlds being sent or loaded right now. */
  busy: string[];
  fail: Record<string, CloudFail>;
  /** The sign-in key has run out and the player has to sign in again. */
  signin: boolean;
  remote: Record<string, Remote>;
  /** The list was read from the place this once (so an empty list is known to be empty). */
  listed: boolean;
  /** What taking in another device's changes just did to a world here: a merge (with how many clashes) or a plain update. */
  notes: Record<string, { kind: 'merged' | 'updated'; clashes: number; at: number }>;
};

let view: CloudView = { busy: [], fail: {}, signin: false, remote: {}, listed: false, notes: {} };
const listeners = new Set<() => void>();
const show = (patch: Partial<CloudView>) => {
  view = { ...view, ...patch };
  for (const l of listeners) l();
};
export function cloudView(): CloudView {
  const state = cloudState();
  if (view.state !== state) view = { ...view, state };
  return view;
}
export function subscribeCloud(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

function keep(s: CloudState | null) {
  cache = s;
  try {
    if (s) localStorage.setItem(STATE_KEY, JSON.stringify(s));
    else localStorage.removeItem(STATE_KEY);
  } catch {}
  show({ state: s ?? undefined });
}

/** For tests: forget what was kept, what was read and what is shown. */
export function resetCloud() {
  cache = null;
  try {
    localStorage.removeItem(STATE_KEY);
  } catch {}
  pending.clear();
  clearTimeout(timer);
  view = { busy: [], fail: {}, signin: false, remote: {}, listed: false, notes: {} };
  dropBases();
  for (const l of listeners) l();
}

/** This device forgets the place and the code; the copies stay where they are. */
export function cloudForget() {
  pending.clear();
  clearTimeout(timer);
  keep(null);
  dropBases();
  show({ busy: [], fail: {}, signin: false, remote: {}, listed: false, notes: {} });
}

/* ---------- A world as a file ---------- */

type WorldFile = {
  kind: typeof WORLD_KIND;
  version: number;
  id: string;
  name: string;
  at: number;
  data: Omit<ParkedWorld['data'], 'save'>;
};

/** A world of this device as it is now; the followed save never goes anywhere. */
const parkedOf = (id: string): ParkedWorld | undefined => {
  const s = useStore.getState();
  return id === s.world.id ? { ...s.world, data: worldOf(s) } : s.worlds.find((w) => w.id === id);
};

const fileOf = (w: ParkedWorld, at: number): WorldFile => {
  const { save: _, ...data } = w.data;
  return { kind: WORLD_KIND, version: FILE_VERSION, id: w.id, name: w.name, at, data };
};

/** What a world is, for telling whether it changed: not which tab is in front. */
const hashOf = async (w: ParkedWorld) => {
  const { save: _s, active: _a, activePower: _p, ...data } = w.data;
  return hex(await sha(JSON.stringify({ name: w.name, data })));
};

/** The world a file holds, checked like one read from a backup; undefined when it isn't one. */
function worldOfFile(f: unknown): { world: ParkedWorld; at: number } | undefined {
  const file = f as Partial<WorldFile> | undefined;
  if (file?.kind !== WORLD_KIND || typeof file.id !== 'string') return undefined;
  const world = cleanParked({ id: file.id, name: file.name, data: file.data }, new Set(), []);
  return world ? { world, at: Number(file.at) || 0 } : undefined;
}

/* ---------- What both devices last agreed on ---------- */

// Kept per world on this device: the world as it was when it was last sent, loaded or taken in. When two devices changed the
// same world, it is what tells which side changed what, so both sets of changes can be kept instead of one copy winning.
const BASE_KEY = 'ficsit-cloudbase-';
type Tree = { name: string; data: Record<string, unknown> };

/** The world the way a loaded copy would read, so the three sides of a merge are cleaned alike. */
const cleaned = (w: ParkedWorld): ParkedWorld | undefined => worldOfFile(JSON.parse(JSON.stringify(fileOf(w, 0))))?.world;
const treeOf = (w: ParkedWorld): Tree => {
  const { save: _s, ...data } = w.data;
  return { name: w.name, data: data as Record<string, unknown> };
};

// Also held in memory, so a browser with no room (or no storage) still merges until the page is closed.
const bases = new Map<string, string>();

async function keepBase(w: ParkedWorld) {
  const c = cleaned(w);
  if (!c) return void bases.delete(w.id);
  const packed = toBase64Url(
    await through(new TextEncoder().encode(JSON.stringify(treeOf(c))), new CompressionStream('deflate-raw'), MAX_UNPACKED),
  );
  bases.set(w.id, packed);
  try {
    localStorage.setItem(BASE_KEY + w.id, packed);
  } catch {}
}

async function baseOf(id: string): Promise<Tree | undefined> {
  try {
    const text = bases.get(id) ?? localStorage.getItem(BASE_KEY + id);
    if (!text) return undefined;
    const t = JSON.parse(
      new TextDecoder().decode(await through(fromBase64Url(text), new DecompressionStream('deflate-raw'), MAX_UNPACKED)),
    );
    return t && typeof t.name === 'string' && t.data && typeof t.data === 'object' ? t : undefined;
  } catch {
    return undefined;
  }
}

/** For tests, and when the copies are forgotten: no record of what was last agreed. */
export function dropBases() {
  bases.clear();
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(BASE_KEY)) localStorage.removeItem(k);
  } catch {}
}

/* ---------- The key to the place ---------- */

let renewing: Promise<Provider | undefined> | undefined;

/** The place with a key that is still good: a sign-in key near its end is renewed first. Undefined when that needs the player. */
async function fresh(st: CloudState): Promise<Provider | undefined> {
  const p = st.provider;
  if ((p.kind !== 'drive' && p.kind !== 'onedrive') || p.until - Date.now() > 60_000) return p;
  renewing ??= (async () => {
    let next: Provider | undefined;
    if (p.kind === 'onedrive') next = await microsoftRenew(p);
    else {
      const r = await googleSignIn(true, p.account);
      next = r.ok ? r.provider : undefined;
    }
    if (next && cloudState()?.code === st.code) keep({ ...st, provider: next });
    show({ signin: !next });
    if (!next && p.kind === 'drive') askOnNextClick();
    return next;
  })().finally(() => {
    renewing = undefined;
  });
  return renewing;
}

// A browser lets a sign-in window open only while the player is clicking, so a Drive key that ran out is renewed on the next click.
let waiting = false;
function askOnNextClick() {
  if (waiting || typeof document === 'undefined') return;
  waiting = true;
  document.addEventListener(
    'pointerdown',
    () => {
      waiting = false;
      if (cloudView().signin) void cloudSignIn(true);
    },
    { once: true },
  );
}

/** Signs in again to the same place (the code stays) and sends what waited. */
export async function cloudSignIn(quiet = false): Promise<{ ok: true } | { ok: false; why: SignInFail }> {
  const st = cloudState();
  if (!st || (st.provider.kind !== 'drive' && st.provider.kind !== 'onedrive')) return { ok: true };
  const r = st.provider.kind === 'drive' ? await googleSignIn(quiet, st.provider.account) : await microsoftSignIn();
  if (!r.ok) return r;
  if (cloudState()?.code === st.code) keep({ ...st, provider: r.provider });
  show({ signin: false });
  flagAll();
  return { ok: true };
}

/* ---------- The list of worlds in the place ---------- */

const listOf = (v: unknown): Record<string, Remote> => {
  const out: Record<string, Remote> = {};
  const worlds = (v as { kind?: unknown; worlds?: Record<string, Partial<Remote>> } | undefined)?.worlds;
  if ((v as { kind?: unknown } | undefined)?.kind !== LIST_KIND || !worlds || typeof worlds !== 'object') return out;
  for (const [id, w] of Object.entries(worlds))
    if (typeof w?.name === 'string') out[id.slice(0, 40)] = { name: w.name.slice(0, 80), at: Number(w.at) || 0, size: Number(w.size) || 0 };
  return out;
};

/** The worlds the place lists under this code. */
async function readList(
  provider: Provider,
  code: string,
): Promise<{ ok: true; worlds: Record<string, Remote>; rev: number } | { ok: false; why: CloudFail }> {
  const { id, key } = await derive(code);
  const r = await storeOf(provider).get(id);
  if (r.status === 404) return { ok: true, worlds: {}, rev: 0 };
  if (r.status !== 200 || !r.row) return { ok: false, why: failOf(r.status) };
  try {
    const v = await open(r.row, key);
    if ((v as { kind?: unknown })?.kind !== LIST_KIND) return { ok: false, why: 'wrong' };
    return { ok: true, worlds: listOf(v), rev: r.row.rev };
  } catch {
    return { ok: false, why: 'wrong' };
  }
}

/** Puts one world in the place's list, taking what another device put there meanwhile. */
async function noteInList(st: CloudState, provider: Provider, id: string, entry: Remote) {
  const store = storeOf(provider);
  const { id: listId, key } = await derive(st.code);
  for (let tries = 0; tries < 3; tries++) {
    const now = await readList(provider, st.code);
    if (!now.ok) return;
    const worlds = { ...now.worlds, [id]: entry };
    const r = await store.put(listId, now.rev, await seal({ kind: LIST_KIND, worlds }, key));
    if (r.status === 200) return show({ remote: worlds, listed: true });
    if (r.status !== 409) return;
  }
}

/** Reads the list of worlds from the place, for the ones this device doesn't have. */
export async function cloudRefresh(): Promise<void> {
  const st = cloudState();
  if (!st) return;
  const provider = await fresh(st);
  if (!provider) return;
  const r = await readList(provider, st.code);
  if (cloudState()?.code === st.code) show(r.ok ? { remote: r.worlds, listed: true } : {});
}

/* ---------- Connecting ---------- */

const MISSING = '0'.repeat(64);

/** Whether the place answers and lets this app in, without keeping anything. */
export async function cloudProbe(provider: Provider): Promise<{ ok: true } | { ok: false; why: CloudFail }> {
  if (!sealable()) return { ok: false, why: 'insecure' };
  const r = await storeOf(provider).get(MISSING);
  return r.status === 200 || r.status === 404 ? { ok: true } : { ok: false, why: failOf(r.status) };
}

/** Starts keeping copies in `provider`: under a code from another device if one is typed, else under a new one. */
export async function cloudConnect(provider: Provider, typed = ''): Promise<{ ok: true } | { ok: false; why: CloudFail }> {
  if (!sealable()) return { ok: false, why: 'insecure' };
  const given = typed.trim() !== '';
  const code = given ? cleanCode(typed) : newCode();
  if (!code) return { ok: false, why: 'wrong' };
  const listed = await readList(provider, code);
  if (!listed.ok) return listed;
  // A typed code opens something, or it is not this person's.
  if (given && listed.rev === 0) return { ok: false, why: 'none' };
  const s = useStore.getState();
  const worlds: Record<string, WorldRec> = {};
  for (const id of [s.world.id, ...s.worlds.map((w) => w.id)]) worlds[id] = blankRec();
  keep({ provider, code, worlds });
  show({ busy: [], fail: {}, signin: false, remote: listed.worlds, listed: true });
  flagAll();
  return { ok: true };
}

/** Ticks or unticks a world; a ticked one is sent soon. */
export function cloudSetAuto(id: string, auto: boolean) {
  const st = cloudState();
  if (!st) return;
  keep({ ...st, worlds: { ...st.worlds, [id]: { ...(st.worlds[id] ?? blankRec()), auto } } });
  if (auto) flag(id);
}

/* ---------- Sending ---------- */

const busy = (id: string, on: boolean) => show({ busy: on ? [...new Set([...view.busy, id])] : view.busy.filter((x) => x !== id) });
const failed = (id: string, why?: CloudFail) => {
  const { [id]: _, ...rest } = view.fail;
  show({ fail: why ? { ...rest, [id]: why } : rest });
};

const sending = new Map<string, Promise<void>>();

/** One thing at a time per world: sending, taking in. */
function queued(id: string, job: () => Promise<void>): Promise<void> {
  const next = (sending.get(id) ?? Promise.resolve()).then(job).finally(() => sending.get(id) === next && sending.delete(id));
  sending.set(id, next);
  return next;
}

/** Sends a world now if it differs from the copy this device last saw. One at a time per world. */
export function cloudSend(id: string): Promise<void> {
  return queued(id, () => run(id));
}

/**
 * Takes another device's copy into this device's world. Where this device changed nothing since it last looked, the copy
 * simply replaces it; where it did, what both changed is merged (from what they last agreed on, or from nothing when
 * `together`), and what then differs from the copy goes up next. 'nobase' means there is no way to tell who changed what.
 */
async function takeIn(
  st: CloudState,
  id: string,
  row: { rev: number; data: string },
  theirs: { world: ParkedWorld; at: number },
  together = false,
): Promise<'ok' | 'moved' | 'nobase' | 'many'> {
  const w = parkedOf(id);
  const rec = st.worlds[id];
  if (!w || !rec) return 'moved';
  const before = await hashOf(w);
  const unchanged = !!rec.hash && before === rec.hash;
  let next = theirs.world;
  let clashes = 0;
  if (!unchanged) {
    const base = together ? ({ name: '', data: {} } as Tree) : await baseOf(id);
    const mine = cleaned(w);
    if (!base || !mine) return 'nobase';
    const r = merge3<Tree>(base, treeOf(mine), treeOf(theirs.world));
    // Which tabs are in front is this device's own.
    const data = { ...r.value.data, active: mine.data.active, activePower: mine.data.activePower };
    const merged = worldOfFile({ kind: WORLD_KIND, version: FILE_VERSION, id, name: r.value.name, at: Date.now(), data });
    if (!merged) return 'nobase';
    next = merged.world;
    clashes = r.clashes;
  }
  // Something was changed while this was worked out: it goes round again.
  const cur = parkedOf(id);
  if (!cur || (await hashOf(cur)) !== before) return 'moved';
  if (!useStore.getState().putWorld(next)) return 'many';
  const now = cloudState();
  if (!now || now.code !== st.code) return 'ok';
  const got = parkedOf(id) ?? next;
  keep({
    ...now,
    worlds: {
      ...now.worlds,
      [id]: {
        ...(now.worlds[id] ?? rec),
        rev: row.rev,
        at: theirs.at,
        size: row.data.length,
        hash: unchanged ? await hashOf(got) : await hashOf(theirs.world),
        changed: unchanged ? theirs.at : Date.now(),
      },
    },
  });
  await keepBase(theirs.world);
  show({ notes: { ...view.notes, [id]: { kind: unchanged ? 'updated' : 'merged', clashes, at: Date.now() } } });
  return 'ok';
}

async function run(id: string) {
  const st = cloudState();
  const w = parkedOf(id);
  const rec = st?.worlds[id];
  if (!st || !rec || !w) return;
  const hash = await hashOf(w);
  if (rec.rev > 0 && hash === rec.hash) return failed(id);
  busy(id, true);
  try {
    const provider = await fresh(st);
    if (!provider) return failed(id, 'denied');
    const store = storeOf(provider);
    const { id: copy, key } = await derive(st.code, id);
    const at = Date.now();
    const sealed = await seal(fileOf(w, at), key);
    let r = await store.put(copy, rec.rev, sealed);
    if (r.status === 409) {
      // Another device saved since this one last looked: its copy stands unless this world changed after it was made.
      const now = await store.get(copy);
      if (now.status === 404) r = await store.put(copy, 0, sealed);
      else if (now.status === 200 && now.row) {
        let theirs: ReturnType<typeof worldOfFile>;
        try {
          theirs = worldOfFile(await open(now.row, key));
        } catch {}
        // This device never saw that copy (a second device, or connected again): it is never written over by itself.
        if (rec.rev === 0) {
          // Both are read the way a loaded copy is, so only the work in them is compared.
          const mine = worldOfFile(JSON.parse(JSON.stringify(fileOf(w, at))));
          if (!theirs || !mine || (await hashOf(theirs.world)) !== (await hashOf(mine.world))) return failed(id, 'exists');
          const st2 = cloudState();
          if (!st2 || st2.code !== st.code) return;
          const seen = { rev: now.row.rev, at: theirs.at, size: now.row.data.length, hash, changed: theirs.at };
          keep({ ...st2, worlds: { ...st2.worlds, [id]: { ...rec, ...seen } } });
          await keepBase(w);
          return failed(id);
        }
        // Another device saved since: its changes and this device's are put together, then what differs goes up on its own.
        if (theirs) {
          const took = await takeIn(st, id, now.row, theirs);
          if (took === 'ok') {
            failed(id);
            void cloudSend(id);
            return;
          }
          if (took === 'moved') return flag(id);
          if (took === 'many') return failed(id, 'many');
        }
        // No way to tell who changed what: the newer one stands.
        if ((theirs?.at ?? 0) > rec.changed) return failed(id, 'behind');
        r = await store.put(copy, now.row.rev, sealed);
      } else r = now;
    }
    if (r.status !== 200 || !r.row) {
      if (r.status === 401 || r.status === 403) show({ signin: provider.kind === 'drive' || provider.kind === 'onedrive' });
      return failed(id, r.status === 404 && rec.rev === 0 ? 'setup' : failOf(r.status));
    }
    const now = cloudState();
    if (!now || now.code !== st.code) return;
    const size = sealed.data.length;
    keep({ ...now, worlds: { ...now.worlds, [id]: { ...(now.worlds[id] ?? rec), rev: r.row.rev, at, size, hash } } });
    failed(id);
    await keepBase(w);
    await noteInList(now, provider, id, { name: w.name, at, size });
  } finally {
    busy(id, false);
  }
}

/** The player's answer to 'exists': the world here goes over the copy in the cloud. */
export async function cloudSendOver(id: string): Promise<void> {
  const st = cloudState();
  const rec = st?.worlds[id];
  if (!st || !rec) return;
  const provider = await fresh(st);
  if (!provider) return failed(id, 'denied');
  const { id: copy } = await derive(st.code, id);
  const r = await storeOf(provider).get(copy);
  if (r.status !== 200 && r.status !== 404) return failed(id, failOf(r.status));
  keep({ ...st, worlds: { ...st.worlds, [id]: { ...rec, rev: r.row?.rev ?? 0, hash: undefined } } });
  await cloudSend(id);
}

/* ---------- Loading ---------- */

export type Loaded =
  | { ok: true }
  | { ok: false; why: CloudFail }
  // The player must say: the cloud copy is older than the world here, or this device has work in that world the cloud never saw.
  | { ok: false; why: 'ask'; kind: 'older' | 'differs'; cloud: number; mine: number };

/** Puts a world's cloud copy in its place on this device. `sure` skips the question about an older copy. */
export async function cloudLoad(id: string, sure = false): Promise<Loaded> {
  const st = cloudState();
  if (!st) return { ok: false, why: 'setup' };
  busy(id, true);
  try {
    const provider = await fresh(st);
    if (!provider) return { ok: false, why: 'denied' };
    const { id: copy, key } = await derive(st.code, id);
    const r = await storeOf(provider).get(copy);
    if (r.status !== 200 || !r.row) return { ok: false, why: failOf(r.status) };
    let found: ReturnType<typeof worldOfFile>;
    try {
      found = worldOfFile(await open(r.row, key));
    } catch {
      return { ok: false, why: 'wrong' };
    }
    if (!found) return { ok: false, why: 'wrong' };
    const here = parkedOf(id);
    const rec = st.worlds[id];
    if (here && !sure && hasPlans(here.data)) {
      const changedSince = !rec?.hash || (await hashOf(here)) !== rec.hash;
      if (changedSince) {
        if (!rec?.hash) return { ok: false, why: 'ask', kind: 'differs', cloud: found.at, mine: rec?.changed ?? 0 };
        // Work since the last look may not be noted yet (it is, a few seconds after the last change).
        const mine = Math.max(rec.changed, pending.get(id) ?? 0);
        if (found.at < mine) return { ok: false, why: 'ask', kind: 'older', cloud: found.at, mine };
      }
    }
    if (!useStore.getState().putWorld(found.world)) return { ok: false, why: 'many' };
    const now = cloudState() ?? st;
    const got = parkedOf(id)!;
    keep({
      ...now,
      worlds: {
        ...now.worlds,
        [id]: {
          auto: now.worlds[id]?.auto ?? true,
          rev: r.row.rev,
          at: found.at,
          size: r.row.data.length,
          hash: await hashOf(got),
          changed: found.at,
        },
      },
    });
    failed(id);
    await keepBase(got);
    return { ok: true };
  } finally {
    busy(id, false);
  }
}

/** The player's answer to 'exists': the copy in the cloud and the world here are put together, and the result goes up. */
export async function cloudCombine(id: string): Promise<void> {
  const st = cloudState();
  if (!st?.worlds[id]) return;
  await queued(id, async () => {
    busy(id, true);
    try {
      const provider = await fresh(st);
      if (!provider) return failed(id, 'denied');
      const { id: copy, key } = await derive(st.code, id);
      const r = await storeOf(provider).get(copy);
      if (r.status !== 200 || !r.row) return failed(id, failOf(r.status));
      let theirs: ReturnType<typeof worldOfFile>;
      try {
        theirs = worldOfFile(await open(r.row, key));
      } catch {}
      if (!theirs) return failed(id, 'wrong');
      const took = await takeIn(st, id, r.row, theirs, true);
      if (took === 'many') return failed(id, 'many');
      failed(id);
      if (took === 'moved') return flag(id);
      if (took === 'ok') void cloudSend(id);
    } finally {
      busy(id, false);
    }
  });
}

/* ---------- Doing it by itself ---------- */

const pending = new Map<string, number>();
let timer: ReturnType<typeof setTimeout> | undefined;

/** A world changed (or should be looked at again): it is sent once nothing has changed for a while. */
function flag(id: string) {
  const st = cloudState();
  if (!st) return;
  // Noted either way, so a later load knows about work that was not sent; only the wait is skipped.
  pending.set(id, Date.now());
  if (st.manual) return;
  clearTimeout(timer);
  timer = setTimeout(() => void cloudSettle(), SEND_AFTER);
}

function flagAll() {
  const s = useStore.getState();
  for (const id of [s.world.id, ...s.worlds.map((w) => w.id)]) flag(id);
}

/**
 * Looks for what other devices sent since: one read of the list, then the worlds whose copy is newer than the one this device
 * last saw are taken in (see takeIn). Nothing happens while sending by itself is off.
 */
export async function cloudPull(): Promise<void> {
  const st = cloudState();
  if (!st || st.manual) return;
  const provider = await fresh(st);
  if (!provider) return;
  const listed = await readList(provider, st.code);
  if (!listed.ok || cloudState()?.code !== st.code) return;
  show({ remote: listed.worlds, listed: true });
  for (const [id, rec] of Object.entries(st.worlds)) {
    const there = listed.worlds[id];
    if (!rec.auto || rec.rev === 0 || !there || there.at === rec.at || sending.has(id)) continue;
    await queued(id, async () => {
      const now = cloudState();
      const mine = now?.worlds[id];
      if (!now || !mine || mine.rev === 0) return;
      const { id: copy, key } = await derive(now.code, id);
      const g = await storeOf(provider).get(copy);
      if (g.status !== 200 || !g.row || g.row.rev <= mine.rev) return;
      let theirs: ReturnType<typeof worldOfFile>;
      try {
        theirs = worldOfFile(await open(g.row, key));
      } catch {}
      if (!theirs) return;
      busy(id, true);
      try {
        const took = await takeIn(now, id, g.row, theirs);
        if (took === 'ok') void cloudSend(id);
        else if (took === 'nobase') failed(id, 'behind');
      } finally {
        busy(id, false);
      }
    });
  }
}

/** The switch for sending by itself; turning it on again sends what is waiting. */
export function cloudSetManual(manual: boolean) {
  const st = cloudState();
  if (!st) return;
  const { manual: _, ...rest } = st;
  keep(manual ? { ...rest, manual: true } : rest);
  if (!manual) flagAll();
}

/** The Send now button: every ticked world that differs from its copy goes at once, not after the wait. */
export function cloudSendNow() {
  flagAll();
  return cloudSettle();
}

/** Looks at every world flagged: notes when it last really changed, and sends the ticked ones that did. */
export async function cloudSettle() {
  const ids = [...pending];
  pending.clear();
  for (const [id, at] of ids) {
    let st = cloudState();
    const w = parkedOf(id);
    if (!st || !w) continue;
    let rec = st.worlds[id];
    const hash = await hashOf(w);
    if (!rec || hash !== rec.hash) {
      st = cloudState();
      if (!st) continue;
      rec = { ...(st.worlds[id] ?? blankRec()), changed: at };
      keep({ ...st, worlds: { ...st.worlds, [id]: rec } });
    }
    if (rec.auto && (hash !== rec.hash || rec.rev === 0)) {
      await cloudSend(id);
      // A place that couldn't be reached is tried again soon.
      const why = view.fail[id];
      if (why === 'offline' || why === 'busy') setTimeout(() => flag(id), 30_000);
    }
  }
}

const watched = (s: ReturnType<typeof useStore.getState>) => [
  s.plans,
  s.power,
  s.tier,
  s.unlocked,
  s.standardOff,
  s.skipped,
  s.inventory,
  s.settings.game,
  s.randomNodes,
  s.world,
];

/** Starts watching the worlds; call once. Returns what stops it. */
export function startCloudSync(): () => void {
  let prev = useStore.getState();
  let was = new Map(prev.worlds.map((w) => [w.id, w]));
  const stop = useStore.subscribe((s) => {
    if (cloudState()) {
      const before = watched(prev);
      if (watched(s).some((v, i) => v !== before[i])) flag(s.world.id);
      for (const w of s.worlds) if (was.get(w.id) !== w) flag(w.id);
    }
    prev = s;
    was = new Map(s.worlds.map((w) => [w.id, w]));
  });
  const online = () => cloudState() && flagAll();
  // Other devices' changes are looked for every minute while the page is in front, and when the player comes back to it.
  const look = () => {
    if (cloudState() && document.visibilityState !== 'hidden') void cloudPull();
  };
  const every = typeof window === 'undefined' ? undefined : setInterval(look, PULL_EVERY);
  if (typeof window !== 'undefined') {
    window.addEventListener('online', online);
    window.addEventListener('focus', look);
    document.addEventListener('visibilitychange', look);
  }
  // Whatever was never sent (or failed last time) goes soon after the app opens.
  if (cloudState()) flagAll();
  return () => {
    stop();
    clearInterval(every);
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', online);
      window.removeEventListener('focus', look);
      document.removeEventListener('visibilitychange', look);
    }
    clearTimeout(timer);
  };
}
