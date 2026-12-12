// Signing in to Google and Microsoft for the two places that need an account. The browser gets a short-lived key for one
// hidden folder of the player's own storage; this site never sees the account itself and keeps nothing on a server.
import { toBase64Url } from './share';
import type { Provider } from './cloudStores';

type Drive = Extract<Provider, { kind: 'drive' }>;
type OneDrive = Extract<Provider, { kind: 'onedrive' }>;

// Public ids of this site's registrations with Google and Microsoft (they are not secrets). Set at build time.
const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};
export const GOOGLE_ID = env.VITE_GOOGLE_CLIENT_ID ?? '';
export const MICROSOFT_ID = env.VITE_MICROSOFT_CLIENT_ID ?? '';

const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const MICROSOFT_SCOPE = 'Files.ReadWrite.AppFolder offline_access User.Read';
const MICROSOFT_AUTH = 'https://login.microsoftonline.com/consumers/oauth2/v2.0';

/** Why a sign-in didn't give a key: closed by the player, refused, blocked from opening, or this build has no registration. */
export type SignInFail = 'closed' | 'denied' | 'blocked' | 'unset' | 'offline';
export type SignIn<T> = { ok: true; provider: T } | { ok: false; why: SignInFail };

const fetchJson = async (url: string, init?: RequestInit) => {
  try {
    const r = await fetch(url, init);
    return { status: r.status, body: await r.json().catch(() => undefined) };
  } catch {
    return { status: 0, body: undefined };
  }
};

type GoogleToken = { access_token?: string; expires_in?: number | string; error?: string };
type GoogleApi = {
  accounts: {
    oauth2: {
      initTokenClient(c: {
        client_id: string;
        scope: string;
        prompt: string;
        callback: (r: GoogleToken) => void;
        error_callback: (e: { type?: string }) => void;
      }): { requestAccessToken(): void };
    };
  };
};

let gsi: Promise<GoogleApi | undefined> | undefined;
/** Google's sign-in script, fetched the first time it is needed. */
const loadGoogle = (): Promise<GoogleApi | undefined> =>
  (gsi ??= new Promise((done) => {
    const there = (window as { google?: GoogleApi }).google;
    if (there?.accounts?.oauth2) return done(there);
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => done((window as { google?: GoogleApi }).google);
    s.onerror = () => {
      gsi = undefined;
      done(undefined);
    };
    document.head.append(s);
  }));

/** Loads Google's script ahead of the click: the sign-in window only opens while the click is still fresh. */
export const warmGoogle = () => {
  if (GOOGLE_ID) void loadGoogle();
};

/** The account's name, for the row that says where the copies are. */
async function googleAccount(token: string): Promise<string | undefined> {
  const r = await fetchJson('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', {
    headers: { authorization: `Bearer ${token}` },
  });
  return typeof r.body?.user?.emailAddress === 'string' ? r.body.user.emailAddress : undefined;
}

/**
 * Asks Google for a key to the app's hidden Drive folder. `quiet` renews without asking when the player already said yes,
 * which a browser only lets through while the player is clicking or typing.
 */
export async function googleSignIn(quiet = false, account?: string): Promise<SignIn<Drive>> {
  if (!GOOGLE_ID) return { ok: false, why: 'unset' };
  const g = await loadGoogle();
  if (!g) return { ok: false, why: 'offline' };
  const got = await new Promise<GoogleToken | { error: SignInFail }>((done) => {
    g.accounts.oauth2
      .initTokenClient({
        client_id: GOOGLE_ID,
        scope: GOOGLE_SCOPE,
        prompt: quiet ? '' : 'select_account',
        callback: done,
        error_callback: (e) =>
          done({ error: e.type === 'popup_closed' ? 'closed' : e.type === 'popup_failed_to_open' ? 'blocked' : 'denied' }),
      })
      .requestAccessToken();
  });
  if ('error' in got && got.error) return { ok: false, why: got.error === 'closed' || got.error === 'blocked' ? got.error : 'denied' };
  const token = (got as GoogleToken).access_token;
  if (!token) return { ok: false, why: 'denied' };
  const until = Date.now() + (Number((got as GoogleToken).expires_in) || 3600) * 1000;
  return { ok: true, provider: { kind: 'drive', token, until, account: (await googleAccount(token)) ?? account } };
}

type MicrosoftToken = { access_token?: string; refresh_token?: string; expires_in?: number };

/** The page the sign-in window comes back to (public/oauth.html), on this site. */
const redirectUri = () => new URL(`${import.meta.env.BASE_URL}oauth.html`, location.origin).href;

async function microsoftAccount(token: string): Promise<string | undefined> {
  const r = await fetchJson('https://graph.microsoft.com/v1.0/me?$select=userPrincipalName,mail', {
    headers: { authorization: `Bearer ${token}` },
  });
  const name = r.body?.mail ?? r.body?.userPrincipalName;
  return typeof name === 'string' ? name : undefined;
}

const fromToken = (t: MicrosoftToken, was?: OneDrive): OneDrive | undefined =>
  t.access_token
    ? {
        kind: 'onedrive',
        token: t.access_token,
        until: Date.now() + (t.expires_in ?? 3600) * 1000,
        refresh: t.refresh_token ?? was?.refresh ?? '',
        account: was?.account,
      }
    : undefined;

/** Signs in with Microsoft in a small window: the code flow with a one-time proof, which needs no secret kept anywhere. */
export async function microsoftSignIn(): Promise<SignIn<OneDrive>> {
  if (!MICROSOFT_ID) return { ok: false, why: 'unset' };
  const verifier = toBase64Url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  const state = toBase64Url(crypto.getRandomValues(new Uint8Array(12)));
  const query = new URLSearchParams({
    client_id: MICROSOFT_ID,
    response_type: 'code',
    redirect_uri: redirectUri(),
    response_mode: 'query',
    scope: MICROSOFT_SCOPE,
    prompt: 'select_account',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
  });
  const popup = window.open(`${MICROSOFT_AUTH}/authorize?${query}`, 'ficsit-sign-in', 'popup,width=520,height=680');
  if (!popup) return { ok: false, why: 'blocked' };
  const back = await new Promise<URLSearchParams | undefined>((done) => {
    const end = (v?: URLSearchParams) => {
      window.removeEventListener('message', heard);
      clearInterval(watch);
      done(v);
    };
    const heard = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.data?.type !== 'ficsit-oauth') return;
      end(new URLSearchParams(String(e.data.search ?? '')));
    };
    window.addEventListener('message', heard);
    const watch = setInterval(() => popup.closed && end(), 500);
  });
  if (!back) return { ok: false, why: 'closed' };
  const code = back.get('code');
  if (!code || back.get('state') !== state) return { ok: false, why: 'denied' };
  const r = await fetchJson(`${MICROSOFT_AUTH}/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: MICROSOFT_ID,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri(),
      code_verifier: verifier,
      scope: MICROSOFT_SCOPE,
    }),
  });
  if (r.status === 0) return { ok: false, why: 'offline' };
  const got = fromToken(r.body ?? {});
  if (!got) return { ok: false, why: 'denied' };
  return { ok: true, provider: { ...got, account: await microsoftAccount(got.token) } };
}

/** A new key from the one kept at sign-in, with no window; undefined when Microsoft won't give one. */
export async function microsoftRenew(p: OneDrive): Promise<OneDrive | undefined> {
  if (!MICROSOFT_ID || !p.refresh) return undefined;
  const r = await fetchJson(`${MICROSOFT_AUTH}/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: MICROSOFT_ID, grant_type: 'refresh_token', refresh_token: p.refresh, scope: MICROSOFT_SCOPE }),
  });
  return fromToken(r.body ?? {}, p);
}
