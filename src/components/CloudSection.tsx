import { useEffect, useState, useSyncExternalStore } from 'react';
import { type StringKey, useT } from '../lib/i18n';
import {
  type CloudFail,
  cleanProvider,
  cloudConnect,
  cloudForget,
  cloudLoad,
  cloudProbe,
  cloudRefresh,
  cloudSendNow,
  cloudCombine,
  cloudSendOver,
  cloudSetAuto,
  cloudSetManual,
  cloudSignIn,
  cloudState,
  cloudView,
  FIREBASE_RULES,
  type Loaded,
  type Provider,
  SUPABASE_SETUP,
  subscribeCloud,
} from '../lib/cloud';
import { GOOGLE_ID, googleSignIn, MICROSOFT_ID, microsoftSignIn, type SignInFail, warmGoogle } from '../lib/cloudAuth';
import type { ProviderKind } from '../lib/cloudStores';
import { useStore } from '../store';
import { ProviderIcon } from './CloudIcons';

type Memory = { forms: Record<string, Record<string, string>>; codes: Record<string, string> };
const MEMORY = 'ficsit-cloud-form';

/** What was typed last time: kept after Disconnect, so connecting again is one click. Passwords and secret keys are not kept. */
const recall = (): Memory => {
  try {
    const m = JSON.parse(localStorage.getItem(MEMORY) ?? '{}');
    const map = (x: unknown) => (x && typeof x === 'object' ? x : {}) as Record<string, never>;
    return { forms: map(m?.forms), codes: map(m?.codes) };
  } catch {
    return { forms: {}, codes: {} };
  }
};
const store = (m: Memory) => {
  try {
    localStorage.setItem(MEMORY, JSON.stringify(m));
  } catch {}
};
const rememberForm = (kind: ProviderKind, form: Record<string, string>) => {
  const plain = Object.fromEntries(Object.entries(form).filter(([key]) => !FIELDS[kind].find((f) => f.key === key)?.secret));
  const m = recall();
  store({ ...m, forms: { ...m.forms, [kind]: plain } });
};
// A code is worth offering again only where something was sent under it, and only for that place.
const rememberCode = () => {
  const st = cloudState();
  if (!st || !Object.values(st.worlds).some((w) => w.rev > 0)) return;
  const m = recall();
  store({ ...m, codes: { ...m.codes, [st.provider.kind]: st.code } });
};

const useCloud = () => useSyncExternalStore(subscribeCloud, cloudView);

// Drive and OneDrive sign in through this site's registration with Google and Microsoft: a build without its id can't.
const KINDS = (['drive', 'onedrive', 'supabase', 'firebase', 'webdav', 's3'] as ProviderKind[]).filter(
  (k) => (k !== 'drive' || GOOGLE_ID) && (k !== 'onedrive' || MICROSOFT_ID),
);

/** What each place asks for, in the order typed. */
const FIELDS: Record<ProviderKind, { key: string; label: StringKey; hold: string; help?: StringKey; secret?: boolean }[]> = {
  drive: [],
  onedrive: [],
  supabase: [
    { key: 'url', label: 'cloudUrl', help: 'cloudUrlHelp', hold: 'https://…supabase.co' },
    { key: 'key', label: 'cloudAnon', help: 'cloudAnonHelp', hold: 'eyJ…' },
  ],
  firebase: [
    { key: 'project', label: 'cloudProject', help: 'cloudProjectHelp', hold: 'my-project' },
    { key: 'key', label: 'cloudApiKey', help: 'cloudApiKeyHelp', hold: 'AIza…' },
  ],
  webdav: [
    { key: 'url', label: 'cloudAddress', hold: 'https://…/remote.php/dav/files/me/ficsit' },
    { key: 'user', label: 'cloudUser', hold: '' },
    { key: 'pass', label: 'cloudPassword', hold: '', secret: true },
  ],
  s3: [
    { key: 'url', label: 'cloudEndpoint', hold: 'https://s3.eu-west-1.amazonaws.com' },
    { key: 'bucket', label: 'cloudBucket', hold: '' },
    { key: 'region', label: 'cloudRegion', hold: 'eu-west-1' },
    { key: 'access', label: 'cloudAccess', hold: '' },
    { key: 'secret', label: 'cloudSecret', hold: '', secret: true },
  ],
};

const NAME = {
  drive: ['cloudDrive', 'cloudDriveHint'],
  onedrive: ['cloudOnedrive', 'cloudOnedriveHint'],
  supabase: ['cloudSupabase', 'cloudSupabaseHint'],
  firebase: ['cloudFirebase', 'cloudFirebaseHint'],
  webdav: ['cloudWebdav', 'cloudWebdavHint'],
  s3: ['cloudS3', 'cloudS3Hint'],
} as const;

const kb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`;
/** The time of day today; the date as well for anything older. */
const when = (at: number, locale: string) => {
  const d = new Date(at);
  const today = new Date().toDateString() === d.toDateString();
  return today
    ? d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false })
    : d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
};

const hostOf = (p: Provider): string => {
  if (p.kind === 'firebase') return p.project;
  if (p.kind === 'drive' || p.kind === 'onedrive') return p.account ?? '';
  try {
    return new URL(p.url).host;
  } catch {
    return '';
  }
};

type Note = { ok: boolean; text: string };
type Ask = { id: string; name: string; kind: 'older' | 'differs'; cloud: number; mine: number };

/** Settings › Cloud: where the copies of the worlds are kept, which worlds go there by themselves, and the code that opens them. */
export function CloudSection() {
  const { t, locale } = useT();
  const cv = useCloud();
  const world = useStore((s) => s.world);
  const parked = useStore((s) => s.worlds);
  const [pick, setPick] = useState<ProviderKind>();
  const [form, setForm] = useState<Record<string, string>>({});
  const [code, setCode] = useState('');
  const [how, setHow] = useState<'new' | 'have'>('new');
  const [step, setStep] = useState<'' | 'test' | 'connect'>('');
  const [note, setNote] = useState<Note>();
  const [ask, setAsk] = useState<Ask>();
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState('');
  const [manual, setManual] = useState('');

  const failText: Record<CloudFail, string> = {
    offline: t('cloudFailOffline'),
    busy: t('cloudFailBusy'),
    big: t('cloudFailBig'),
    full: t('cloudFailFull'),
    none: t('cloudFailNone'),
    behind: t('cloudFailBehind'),
    wrong: t('cloudFailWrong'),
    denied: t('cloudFailDenied'),
    setup: t('cloudFailSetup'),
    many: t('cloudFailMany'),
    insecure: t('cloudFailInsecure'),
    exists: t('cloudFailExists'),
  };
  const signText = (why: SignInFail, who: string) =>
    why === 'unset'
      ? t('cloudSignUnset', { who })
      : why === 'closed'
        ? t('cloudSignClosed')
        : why === 'blocked'
          ? t('cloudSignBlocked')
          : why === 'offline'
            ? t('cloudFailOffline')
            : t('cloudSignDenied');

  const st = cv.state;
  // Opening the section reads what the place lists, for the worlds this device doesn't have.
  const connected = !!st;
  useEffect(() => {
    if (connected) void cloudRefresh();
  }, [connected]);

  const copy = (what: string, text: string) => {
    // Without a secure page the browser refuses the clipboard: show the text selected, so Ctrl+C does it.
    const show = () => setManual(what);
    if (!navigator.clipboard) return show();
    navigator.clipboard.writeText(text).then(() => {
      setManual('');
      setCopied(what);
      setTimeout(() => setCopied(''), 1500);
    }, show);
  };

  const provider = (kind: ProviderKind): Provider | undefined => cleanProvider({ kind, ...form });

  const run = async (kind: ProviderKind, test: boolean) => {
    setNote(undefined);
    setStep(test ? 'test' : 'connect');
    rememberForm(kind, form);
    try {
      let place: Provider | undefined;
      if (kind === 'drive' || kind === 'onedrive') {
        const r = kind === 'drive' ? await googleSignIn() : await microsoftSignIn();
        if (!r.ok) return setNote({ ok: false, text: signText(r.why, t(NAME[kind][0])) });
        place = r.provider;
      } else {
        place = provider(kind);
        if (!place) return setNote({ ok: false, text: t('cloudFill') });
      }
      const r = test ? await cloudProbe(place) : await cloudConnect(place, how === 'have' ? code : '');
      if (!r.ok) return setNote({ ok: false, text: failText[r.why] });
      if (test) return setNote({ ok: true, text: t('cloudTestOk') });
      setPick(undefined);
      setForm({});
    } finally {
      setStep('');
    }
  };

  const load = async (id: string, name: string, sure = false) => {
    setNote(undefined);
    const r: Loaded = await cloudLoad(id, sure);
    if (r.ok) {
      setAsk(undefined);
      return setNote({ ok: true, text: t('cloudLoaded', { name }) });
    }
    if (r.why === 'ask') return setAsk({ id, name, kind: r.kind, cloud: r.cloud, mine: r.mine });
    setNote({ ok: false, text: failText[r.why] });
  };

  if (!st) {
    return (
      <>
        <p className="hint cloud-lead">{t('cloudLead')}</p>
        {KINDS.map((k) => {
          const on = pick === k;
          return (
            <div key={k}>
              <div className="setting provider" data-on={on ? '' : undefined}>
                <ProviderIcon kind={k} />
                <div className="setting-text">
                  <span className="setting-label">{t(NAME[k][0])}</span>
                  <span className="setting-hint">{t(NAME[k][1])}</span>
                </div>
                <div className="setting-control">
                  <button
                    type="button"
                    className="ghost-button"
                    aria-expanded={on}
                    onClick={() => {
                      setPick(on ? undefined : k);
                      if (k === 'drive') warmGoogle();
                      const m = recall();
                      setForm(m.forms[k] ?? {});
                      setCode(m.codes[k] ?? '');
                      setHow(m.codes[k] ? 'have' : 'new');
                      setNote(undefined);
                    }}
                  >
                    {on ? t('cloudSelected') : t('cloudConnect')}
                  </button>
                </div>
              </div>
              {on && (
                <div className="cloud-form">
                  <div className="setting">
                    <div className="setting-text">
                      <span className="setting-label">{t('cloudHow')}</span>
                    </div>
                    <div className="setting-control">
                      <div className="segmented" role="radiogroup" aria-label={t('cloudHow')}>
                        {(['new', 'have'] as const).map((h) => (
                          <button key={h} type="button" role="radio" aria-checked={how === h} onClick={() => setHow(h)}>
                            {t(h === 'new' ? 'cloudHowNew' : 'cloudHowHave')}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  {FIELDS[k].map((f) => (
                    <div className="setting" key={f.key}>
                      <div className="setting-text">
                        <label className="setting-label" htmlFor={`cloud-${f.key}`}>
                          {t(f.label)}
                        </label>
                        {f.help && <span className="setting-hint">{t(f.help)}</span>}
                      </div>
                      <div className="setting-control">
                        <input
                          id={`cloud-${f.key}`}
                          className="search cloud-field"
                          type={f.secret ? 'password' : 'text'}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder={f.hold}
                          value={form[f.key] ?? ''}
                          onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                        />
                      </div>
                    </div>
                  ))}
                  {k === 'supabase' && (
                    <div className="setting">
                      <div className="setting-text">
                        <span className="setting-label">{t('cloudTable')}</span>
                        <span className="setting-hint">{t('cloudTableHint')}</span>
                      </div>
                      <div className="setting-control">
                        <button type="button" className="ghost-button" onClick={() => copy('sql', SUPABASE_SETUP)}>
                          {copied === 'sql' ? t('cloudCopied') : t('cloudCopySql')}
                        </button>
                      </div>
                    </div>
                  )}
                  {k === 'firebase' && (
                    <div className="setting">
                      <div className="setting-text">
                        <span className="setting-label">{t('cloudRules')}</span>
                        <span className="setting-hint">{t('cloudRulesHint')}</span>
                      </div>
                      <div className="setting-control">
                        <button type="button" className="ghost-button" onClick={() => copy('rules', FIREBASE_RULES)}>
                          {copied === 'rules' ? t('cloudCopied') : t('cloudCopyRules')}
                        </button>
                      </div>
                    </div>
                  )}
                  {manual && (k === 'supabase' || k === 'firebase') && (
                    <textarea
                      className="search cloud-text"
                      readOnly
                      rows={8}
                      aria-label={t(k === 'supabase' ? 'cloudTable' : 'cloudRules')}
                      value={manual === 'sql' ? SUPABASE_SETUP : FIREBASE_RULES}
                      onFocus={(e) => e.currentTarget.select()}
                      ref={(el) => el?.select()}
                    />
                  )}
                  {how === 'have' && (
                    <div className="setting">
                      <div className="setting-text">
                        <label className="setting-label" htmlFor="cloud-code">
                          {t('cloudHaveCode')}
                        </label>
                        <span className="setting-hint">{t('cloudHaveCodeHint')}</span>
                      </div>
                      <div className="setting-control">
                        <input
                          id="cloud-code"
                          className="search cloud-field"
                          type="text"
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                          value={code}
                          onChange={(e) => setCode(e.target.value)}
                        />
                      </div>
                    </div>
                  )}
                  <div className="setting">
                    <div className="setting-text">
                      <span className="setting-hint">{k === 'drive' || k === 'onedrive' ? '' : t('cloudCorsHint')}</span>
                    </div>
                    <div className="setting-control cloud-act">
                      {k !== 'drive' && k !== 'onedrive' && (
                        <button type="button" className="ghost-button" disabled={!!step} onClick={() => void run(k, true)}>
                          {step === 'test' ? t('cloudTesting') : t('cloudTest')}
                        </button>
                      )}
                      <button type="button" className="ghost-button on" disabled={!!step} onClick={() => void run(k, false)}>
                        {step === 'connect'
                          ? t('cloudConnecting')
                          : k === 'drive' || k === 'onedrive'
                            ? t('cloudSignIn')
                            : t('cloudConnect')}
                      </button>
                    </div>
                  </div>
                  {note && (
                    <p className={`setting-note ${note.ok ? 'ok' : 'bad'}`} role="status">
                      {note.text}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </>
    );
  }

  const kind = st.provider.kind;
  const here = [world, ...parked].map((w) => ({ id: w.id, name: w.name }));
  const there = Object.entries(cv.remote).filter(([id]) => !here.some((w) => w.id === id));
  const detail = hostOf(st.provider);
  return (
    <>
      <div className="setting provider" data-on="">
        <ProviderIcon kind={kind} />
        <div className="setting-text">
          <span className="setting-label">{t(NAME[kind][0])}</span>
          {detail && <span className="setting-hint">{detail}</span>}
        </div>
        <div className="setting-control cloud-act">
          {cv.signin && (
            <button
              type="button"
              className="ghost-button"
              onClick={() => void cloudSignIn().then((r) => !r.ok && setNote({ ok: false, text: signText(r.why, t(NAME[kind][0])) }))}
            >
              {t('cloudSignInAgain')}
            </button>
          )}
          <button type="button" className="ghost-button" disabled={cv.busy.length > 0} onClick={() => void cloudSendNow()}>
            {t('cloudSendNow')}
          </button>
          <button
            type="button"
            className="ghost-button danger"
            onClick={() => {
              rememberCode();
              cloudForget();
              setAsk(undefined);
              setNote(undefined);
              setShown(false);
            }}
          >
            {t('cloudDisconnect')}
          </button>
        </div>
      </div>
      <div className="setting">
        <div className="setting-text">
          <span className="setting-label">{t('cloudAuto')}</span>
          <span className="setting-hint">{t('cloudAutoHint')}</span>
        </div>
        <div className="setting-control">
          <button
            type="button"
            role="switch"
            aria-checked={!st.manual}
            aria-label={t('cloudAuto')}
            className="toggle"
            onClick={() => cloudSetManual(!st.manual)}
          >
            <span className="toggle-knob" />
          </button>
        </div>
      </div>
      {here.map((w) => {
        const rec = st.worlds[w.id];
        const auto = rec?.auto !== false;
        const sending = cv.busy.includes(w.id);
        // What taking in another device's changes did, for a few minutes.
        const note = cv.notes[w.id];
        const noted =
          note && Date.now() - note.at < 600_000
            ? note.kind === 'updated'
              ? t('cloudUpdatedFrom', { time: when(note.at, locale) })
              : note.clashes
                ? t('cloudMergedClash', { time: when(note.at, locale), n: note.clashes })
                : t('cloudMerged', { time: when(note.at, locale) })
            : '';
        const hint = sending
          ? t('cloudSending')
          : cv.fail[w.id]
            ? failText[cv.fail[w.id]]
            : noted || (rec && rec.rev > 0 ? t('cloudSent', { time: when(rec.at, locale), size: kb(rec.size) }) : t('cloudNotSent'));
        return (
          <div className="setting wrow" key={w.id} data-off={auto ? undefined : ''}>
            <label className="wcheck">
              <input type="checkbox" checked={auto} aria-label={w.name} onChange={(e) => cloudSetAuto(w.id, e.target.checked)} />
            </label>
            <div className="setting-text">
              <span className="setting-label world-name">{w.name}</span>
              <span className="setting-hint" role={cv.fail[w.id] ? 'alert' : undefined}>
                {hint}
              </span>
            </div>
            <div className="setting-control">
              <button type="button" className="ghost-button" disabled={sending} onClick={() => void load(w.id, w.name)}>
                <span>
                  {t('cloudLoad')}
                  <span className="cloud-long"> {t('cloudLoadLong')}</span>
                </span>
              </button>
            </div>
          </div>
        );
      })}
      {there.map(([id, w]) => (
        <div className="setting wrow" key={id}>
          <span className="wcheck" />
          <div className="setting-text">
            <span className="setting-label world-name">{w.name}</span>
            <span className="setting-hint">{t('cloudOnlyThere', { time: when(w.at, locale) })}</span>
          </div>
          <div className="setting-control">
            <button type="button" className="ghost-button" disabled={cv.busy.includes(id)} onClick={() => void load(id, w.name)}>
              <span>
                {t('cloudLoad')}
                <span className="cloud-long"> {t('cloudLoadLong')}</span>
              </span>
            </button>
          </div>
        </div>
      ))}
      {here
        .filter((w) => cv.fail[w.id] === 'exists' && ask?.id !== w.id)
        .map((w) => (
          <div className="setting cloud-ask" key={w.id} role="alert">
            <div className="setting-text">
              <span className="setting-label">{t('cloudExistsTitle')}</span>
              <span className="setting-hint">{t('cloudExistsHint', { name: w.name })}</span>
            </div>
            <div className="setting-control cloud-act">
              <button type="button" className="ghost-button" onClick={() => void load(w.id, w.name, true)}>
                {t('cloudLoadIt')}
              </button>
              <button type="button" className="ghost-button" onClick={() => void cloudCombine(w.id)}>
                {t('cloudCombine')}
              </button>
              <button type="button" className="ghost-button danger" onClick={() => void cloudSendOver(w.id)}>
                {t('cloudSendOver')}
              </button>
            </div>
          </div>
        ))}
      {ask && (
        <div className="setting cloud-ask" role="alert">
          <div className="setting-text">
            <span className="setting-label">{ask.kind === 'older' ? t('cloudOlderTitle') : t('cloudDiffersTitle')}</span>
            <span className="setting-hint">
              {ask.kind === 'older'
                ? t('cloudOlderHint', { name: ask.name, cloud: when(ask.cloud, locale), mine: when(ask.mine, locale) })
                : t('cloudDiffersHint', { name: ask.name })}
            </span>
          </div>
          <div className="setting-control cloud-act">
            <button type="button" className="ghost-button" onClick={() => setAsk(undefined)}>
              {t('cloudKeepMine')}
            </button>
            <button type="button" className="ghost-button danger" onClick={() => void load(ask.id, ask.name, true)}>
              {ask.kind === 'older' ? t('cloudLoadOlder') : t('cloudLoadIt')}
            </button>
          </div>
        </div>
      )}
      {note && (
        <p className={`setting-note ${note.ok ? 'ok' : 'bad'}`} role="status">
          {note.text}
        </p>
      )}
      <div className="setting cloud-codebox">
        <div className="setting-text">
          <span className="setting-label">{t('cloudCode')}</span>
          <span className={`setting-hint${shown ? ' cloud-code' : ''}`}>{shown ? st.code : t('cloudCodeHint')}</span>
        </div>
        <div className="setting-control cloud-act">
          <button type="button" className="ghost-button" aria-pressed={shown} onClick={() => setShown(!shown)}>
            {shown ? t('cloudHide') : t('cloudShow')}
          </button>
          <button type="button" className="ghost-button" onClick={() => copy('code', st.code)}>
            {copied === 'code' ? t('cloudCopied') : t('cloudCopy')}
          </button>
        </div>
      </div>
    </>
  );
}
