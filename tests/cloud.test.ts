import { afterEach, describe, expect, test } from 'bun:test';
import { cleanCode, cleanProvider, derive, newCode, open, seal, storeOf } from '../src/lib/cloud';
import { signV4 } from '../src/lib/cloudStores';
import {
  DAV,
  DRIVE,
  FIRE,
  fakeDav,
  fakeDrive,
  fakeFirestore,
  fakeOneDrive,
  fakeS3,
  fakeSupabase,
  ONE,
  realFetch,
  S3,
  SUPA,
} from './helpers/cloud-fakes';

describe('the code and the copy closed with it', () => {
  test('a new code is 24 characters in groups of four and reads back the same however it is typed', () => {
    const code = newCode();
    expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){5}[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(cleanCode(code.toLowerCase().replaceAll('-', ' '))).toBe(code);
    expect(cleanCode(code.slice(0, -1))).toBeUndefined();
    expect(cleanCode('')).toBeUndefined();
  });

  test('look-alike letters are read as the digits they stand for', () => {
    expect(cleanCode('OOOO-IIII-LLLL-0000-1111-0O1I')).toBe('0000-1111-1111-0000-1111-0011');
  });

  test('the row name and the key come from the code alone, and a copy opens only with its own key', async () => {
    const a = await derive(newCode());
    const again = await derive(newCode());
    expect(a.id).toMatch(/^[0-9a-f]{64}$/);
    expect(a.id).not.toBe(again.id);
    const file = { kind: 'ficsit-planner', plans: [{ name: 'Factory 1', targets: [['Desc_Motor_C', 10]] }] };
    const sealed = await seal(file, a.key);
    expect(sealed.iv).toHaveLength(16);
    expect(sealed.data).not.toContain('Motor');
    expect(await open(sealed, a.key)).toEqual(file);
    await expect(open(sealed, again.key)).rejects.toThrow();
    await expect(open({ ...sealed, data: `${sealed.data.slice(0, -4)}AAAA` }, a.key)).rejects.toThrow();
  });
});

const ID = 'a'.repeat(64);
const SEALED = { iv: 'A'.repeat(16), data: 'abc' };
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('a Supabase project of the player', () => {
  test('a first save, a later save, a read and a drop', async () => {
    const rows = fakeSupabase({ key: 'anon' });
    const store = storeOf(SUPA);
    expect(await store.get(ID)).toEqual({ status: 404 });
    expect((await store.put(ID, 0, SEALED)).row?.rev).toBe(1);
    expect((await store.put(ID, 1, { ...SEALED, data: 'def' })).row?.rev).toBe(2);
    expect((await store.get(ID)).row).toMatchObject({ rev: 2, data: 'def' });
    expect((await store.drop(ID)).status).toBe(204);
    expect(rows.size).toBe(0);
  });

  test('the new publishable key goes in apikey only, the old JWT key in both headers', async () => {
    const seen: Record<string, string>[] = [];
    fakeSupabase();
    const inner = globalThis.fetch;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(Object.fromEntries(new Headers(init?.headers).entries()));
      return inner(input, init);
    }) as typeof fetch;
    await storeOf({ ...SUPA, key: 'sb_publishable_abc' }).get(ID);
    await storeOf({ ...SUPA, key: 'eyJhbGciOi.x.y' }).get(ID);
    expect(seen[0]).toMatchObject({ apikey: 'sb_publishable_abc' });
    expect(seen[0].authorization).toBeUndefined();
    expect(seen[1].authorization).toBe('Bearer eyJhbGciOi.x.y');
  });

  test('OneDrive: where the content address is refused across sites, the file’s download link reads it', async () => {
    fakeOneDrive({ token: 'tok', refuseRedirect: true });
    const store = storeOf(ONE);
    await store.put(ID, 0, SEALED);
    expect((await store.get(ID)).row?.data).toBe('abc');
    expect((await store.put(ID, 1, { ...SEALED, data: 'def' })).row?.rev).toBe(2);
    expect((await store.get(ID)).status).toBe(200);
  });

  test('a server that ignores "only if new" still does not lose a copy that is there', async () => {
    const files = fakeDav({ lax: true });
    const store = storeOf(DAV);
    await store.put(ID, 0, SEALED);
    const before = [...files.values()][0].text;
    expect((await store.put(ID, 0, { ...SEALED, data: 'other' })).status).toBe(409);
    expect([...files.values()][0].text).toBe(before);
  });

  test('a device that is behind is told, and its save is not taken', async () => {
    const rows = fakeSupabase();
    const store = storeOf(SUPA);
    await store.put(ID, 0, SEALED);
    await store.put(ID, 1, { ...SEALED, data: 'def' });
    expect((await store.put(ID, 1, { ...SEALED, data: 'old' })).status).toBe(409);
    expect((await store.put(ID, 0, { ...SEALED, data: 'old' })).status).toBe(409);
    expect(rows.get(ID)?.data).toBe('def');
  });

  test('a wrong key, a missing table and an unreachable project are told apart', async () => {
    fakeSupabase({ key: 'other' });
    expect((await storeOf(SUPA).get(ID)).status).toBe(401);
    fakeSupabase({ table: false });
    expect((await storeOf(SUPA).get(ID)).status).toBe(501);
    globalThis.fetch = (async () => {
      throw new TypeError('blocked');
    }) as unknown as typeof fetch;
    expect((await storeOf(SUPA).get(ID)).status).toBe(0);
  });
});

describe('a WebDAV folder of the player', () => {
  test('a first save, a later save, a read and a drop', async () => {
    const files = fakeDav();
    const store = storeOf(DAV);
    expect((await store.get(ID)).status).toBe(404);
    expect((await store.put(ID, 0, SEALED)).row?.rev).toBe(1);
    expect([...files.keys()]).toEqual([`https://cloud.example.com/dav/ficsit-${ID.slice(0, 24)}.json`]);
    expect((await store.put(ID, 1, { ...SEALED, data: 'def' })).row?.rev).toBe(2);
    expect((await store.get(ID)).row).toMatchObject({ rev: 2, data: 'def' });
    expect((await store.drop(ID)).status).toBe(204);
    expect(files.size).toBe(0);
  });

  test('a device that is behind is told; a save to a file that is gone is "none"; a wrong password is denied', async () => {
    fakeDav();
    const store = storeOf(DAV);
    await store.put(ID, 0, SEALED);
    await store.put(ID, 1, SEALED);
    expect((await store.put(ID, 1, SEALED)).status).toBe(409);
    expect((await store.put(ID, 0, SEALED)).status).toBe(409);
    expect((await store.put('b'.repeat(64), 3, SEALED)).status).toBe(404);
    expect((await storeOf({ ...DAV, user: '' }).get(ID)).status).toBe(401);
  });
});

describe('the provider setting', () => {
  test('is kept only when it has what the place needs', () => {
    expect(cleanProvider({ kind: 'supabase', url: ' https://abc.supabase.co ', key: ' k ' })).toEqual({
      kind: 'supabase',
      url: 'https://abc.supabase.co',
      key: 'k',
    });
    expect(cleanProvider({ kind: 'supabase', url: 'https://abc.supabase.co', key: '' })).toBeUndefined();
    expect(cleanProvider({ kind: 'webdav', url: 'ftp://x' })).toBeUndefined();
    expect(cleanProvider({ kind: 'webdav', url: 'http://nas.local/dav' })).toEqual({
      kind: 'webdav',
      url: 'http://nas.local/dav',
      user: '',
      pass: '',
    });
    expect(cleanProvider({ kind: 'mongo', url: 'https://x' })).toBeUndefined();
    expect(cleanProvider(null)).toBeUndefined();
  });
});

describe('every place keeps a copy the same way', () => {
  const places = [
    ['Firebase', FIRE, () => fakeFirestore()],
    ['an S3 bucket', S3, () => fakeS3()],
    ['Google Drive', DRIVE, () => fakeDrive({ token: 'tok' })],
    ['OneDrive', ONE, () => fakeOneDrive({ token: 'tok' })],
    ['WebDAV with versions', DAV, () => fakeDav({ etags: true })],
  ] as const;
  for (const [name, place, set] of places) {
    test(`${name}: a first save, a later save, a read and a drop`, async () => {
      set();
      const store = storeOf(place);
      expect((await store.get(ID)).status).toBe(404);
      expect((await store.put(ID, 0, SEALED)).row?.rev).toBe(1);
      expect((await store.put(ID, 1, { ...SEALED, data: 'def' })).row?.rev).toBe(2);
      expect((await store.get(ID)).row).toMatchObject({ rev: 2, data: 'def' });
      expect((await store.drop(ID)).status).toBe(204);
      expect((await store.get(ID)).status).toBe(404);
    });

    test(`${name}: a device that is behind is told, and its save is not taken`, async () => {
      set();
      const store = storeOf(place);
      await store.put(ID, 0, SEALED);
      await store.put(ID, 1, { ...SEALED, data: 'def' });
      expect((await store.put(ID, 1, { ...SEALED, data: 'old' })).status).toBe(409);
      expect((await store.put(ID, 0, { ...SEALED, data: 'old' })).status).toBe(409);
      expect((await store.get(ID)).row?.data).toBe('def');
    });
  }

  test('Firebase: a database that was never made reads as not set up; a bad key as denied; no network as 0', async () => {
    fakeFirestore({ database: false });
    expect((await storeOf(FIRE).get(ID)).status).toBe(501);
    globalThis.fetch = (async () => new Response('{}', { status: 403 })) as unknown as typeof fetch;
    expect((await storeOf(FIRE).get(ID)).status).toBe(403);
    globalThis.fetch = (async () => {
      throw new TypeError('blocked');
    }) as unknown as typeof fetch;
    expect((await storeOf(FIRE).get(ID)).status).toBe(0);
  });

  test('Firebase: a new project (no API, locked rules) reads as not set up; a bad key as denied', async () => {
    const says = (status: number, body: unknown) => {
      globalThis.fetch = (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
    };
    says(403, {
      error: { status: 'PERMISSION_DENIED', message: 'Cloud Firestore API has not been used in project 1 before or it is disabled.' },
    });
    expect((await storeOf(FIRE).get(ID)).status).toBe(501);
    says(403, { error: { status: 'PERMISSION_DENIED', message: 'Missing or insufficient permissions.' } });
    expect((await storeOf(FIRE).get(ID)).status).toBe(501);
    says(400, { error: { status: 'INVALID_ARGUMENT', message: 'API key not valid. Please pass a valid API key.' } });
    expect((await storeOf(FIRE).get(ID)).status).toBe(401);
  });

  test('Firebase: a replace is refused when the document changed after it was read', async () => {
    const docs = fakeFirestore();
    const store = storeOf(FIRE);
    await store.put(ID, 0, SEALED);
    const real = globalThis.fetch;
    // Another device saves between this one's read and its write.
    globalThis.fetch = (async (input: string, init?: RequestInit) => {
      const r = await real(input, init);
      if (init?.method === undefined || init.method === 'GET') docs.get(ID)!.time += 1;
      return r;
    }) as unknown as typeof fetch;
    expect((await store.put(ID, 1, SEALED)).status).toBe(409);
  });

  test('a sign-in that ran out is denied', async () => {
    fakeDrive({ token: 'other' });
    expect((await storeOf(DRIVE).get(ID)).status).toBe(401);
    fakeOneDrive({ token: 'other' });
    expect((await storeOf(ONE).get(ID)).status).toBe(401);
  });

  test('S3: the request is signed the way AWS documents it', async () => {
    const a = await signV4({
      method: 'GET',
      path: '/test.txt',
      headers: {
        host: 'examplebucket.s3.amazonaws.com',
        range: 'bytes=0-9',
        'x-amz-content-sha256': 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        'x-amz-date': '20130524T000000Z',
      },
      payload: '',
      date: '20130524T000000Z',
      region: 'us-east-1',
      access: 'AKIAIOSFODNN7EXAMPLE',
      secret: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    });
    expect(a).toContain('Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41');
  });
});

describe('the provider setting, for the other places', () => {
  test('Firebase, S3 and the sign-ins are kept only with what they need', () => {
    expect(cleanProvider({ kind: 'firebase', project: 'my-project', key: ' k ' })).toEqual({
      kind: 'firebase',
      project: 'my-project',
      key: 'k',
    });
    expect(cleanProvider({ kind: 'firebase', project: 'a b', key: 'k' })).toBeUndefined();
    expect(cleanProvider({ ...S3, region: '' })).toBeUndefined();
    expect(cleanProvider(S3)).toEqual(S3);
    expect(cleanProvider({ kind: 'drive', token: 't', until: 5 })).toEqual({ kind: 'drive', token: 't', until: 5 });
    expect(cleanProvider({ kind: 'drive', token: '', until: 5 })).toBeUndefined();
    expect(cleanProvider({ kind: 'onedrive', token: 't', until: 5, refresh: 'r' })).toEqual({
      kind: 'onedrive',
      token: 't',
      until: 5,
      refresh: 'r',
    });
  });
});
