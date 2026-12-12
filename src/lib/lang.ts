import { en } from '../locales/en';
import { setGameNames } from './gameNames';

export type Messages = typeof en;
export type StringKey = keyof Messages;

/** One language: the name as its own speakers write it, the locale numbers are written in, and where its strings live. */
type Entry = { name: string; locale: string; load: () => Promise<Partial<Messages>>; names: () => Promise<Record<string, string>> };

const from = (m: Promise<{ default: Partial<Messages> }>) => m.then((x) => x.default);

// Each language is its own chunk: only the one in use is fetched. A regional one (es-419, pt-PT) is the main
// language with a few words changed, so it is a small file.
const ENTRIES = {
  en: { name: 'English', locale: 'en-US', load: async () => ({}), names: async () => ({}) },
  tr: {
    name: 'Türkçe',
    locale: 'tr-TR',
    load: () => from(import('../locales/tr')),
    names: () => import('../data/names/tr.json').then((m) => m.default),
  },
  de: {
    name: 'Deutsch',
    locale: 'de-DE',
    load: () => from(import('../locales/de')),
    names: () => import('../data/names/de.json').then((m) => m.default),
  },
  fr: {
    name: 'Français',
    locale: 'fr-FR',
    load: () => from(import('../locales/fr')),
    names: () => import('../data/names/fr.json').then((m) => m.default),
  },
  es: {
    name: 'Español (España)',
    locale: 'es-ES',
    load: () => from(import('../locales/es')),
    names: () => import('../data/names/es.json').then((m) => m.default),
  },
  'es-419': {
    name: 'Español (Latinoamérica)',
    locale: 'es-MX',
    load: () => from(import('../locales/es-419')),
    names: () => import('../data/names/es-419.json').then((m) => m.default),
  },
  'pt-BR': {
    name: 'Português (Brasil)',
    locale: 'pt-BR',
    load: () => from(import('../locales/pt-BR')),
    names: () => import('../data/names/pt-BR.json').then((m) => m.default),
  },
  'pt-PT': {
    name: 'Português (Portugal)',
    locale: 'pt-PT',
    load: () => from(import('../locales/pt-PT')),
    names: () => import('../data/names/pt-PT.json').then((m) => m.default),
  },
  nl: {
    name: 'Nederlands',
    locale: 'nl-NL',
    load: () => from(import('../locales/nl')),
    names: () => import('../data/names/nl.json').then((m) => m.default),
  },
  it: {
    name: 'Italiano',
    locale: 'it-IT',
    load: () => from(import('../locales/it')),
    names: () => import('../data/names/it.json').then((m) => m.default),
  },
  pl: {
    name: 'Polski',
    locale: 'pl-PL',
    load: () => from(import('../locales/pl')),
    names: () => import('../data/names/pl.json').then((m) => m.default),
  },
  cs: {
    name: 'Čeština',
    locale: 'cs-CZ',
    load: () => from(import('../locales/cs')),
    names: () => import('../data/names/cs.json').then((m) => m.default),
  },
  sk: {
    name: 'Slovenčina',
    locale: 'sk-SK',
    load: () => from(import('../locales/sk')),
    names: () => import('../data/names/sk.json').then((m) => m.default),
  },
  uk: {
    name: 'Українська',
    locale: 'uk-UA',
    load: () => from(import('../locales/uk')),
    names: () => import('../data/names/uk.json').then((m) => m.default),
  },
  ru: {
    name: 'Русский',
    locale: 'ru-RU',
    load: () => from(import('../locales/ru')),
    names: () => import('../data/names/ru.json').then((m) => m.default),
  },
  'zh-CN': {
    name: '简体中文',
    locale: 'zh-CN',
    load: () => from(import('../locales/zh-CN')),
    names: () => import('../data/names/zh-CN.json').then((m) => m.default),
  },
  ja: {
    name: '日本語',
    locale: 'ja-JP',
    load: () => from(import('../locales/ja')),
    names: () => import('../data/names/ja.json').then((m) => m.default),
  },
  ko: {
    name: '한국어',
    locale: 'ko-KR',
    load: () => from(import('../locales/ko')),
    names: () => import('../data/names/ko.json').then((m) => m.default),
  },
  th: {
    name: 'ไทย',
    locale: 'th-TH',
    load: () => from(import('../locales/th')),
    names: () => import('../data/names/th.json').then((m) => m.default),
  },
} satisfies Record<string, Entry>;

export type Lang = keyof typeof ENTRIES;

const loaded: Partial<Record<Lang, Messages>> = { en };
const loading = new Map<Lang, Promise<void>>();

/** UI languages in the order the picker lists them. */
export const LANGS = Object.fromEntries(
  (Object.entries(ENTRIES) as [Lang, Entry][]).map(([id, e]) => [
    id,
    {
      name: e.name,
      locale: e.locale,
      // A language not loaded yet reads as English, and so does a string it has not been given.
      get messages(): Messages {
        return loaded[id] ?? en;
      },
    },
  ]),
) as Record<Lang, { name: string; locale: string; readonly messages: Messages }>;

/** Fetches a language's strings and the game's names in it; until it has finished the app shows English. Safe to call again. */
export async function loadLang(lang: Lang): Promise<void> {
  await loadStrings(lang);
  setGameNames(await ENTRIES[lang].names().catch(() => ({})));
}

function loadStrings(lang: Lang): Promise<void> {
  if (loaded[lang]) return Promise.resolve();
  let p = loading.get(lang);
  if (!p) {
    p = ENTRIES[lang as keyof typeof ENTRIES].load().then(
      (own) => {
        loaded[lang] = { ...en, ...own };
      },
      () => {
        // Offline and not cached: stay in English; the next try may work.
        loading.delete(lang);
      },
    );
    loading.set(lang, p);
  }
  return p;
}

export const isLang = (x: unknown): x is Lang => typeof x === 'string' && x in ENTRIES;

/** Which of our languages a browser's language tag (es-MX, pt-PT, zh-Hant-TW) is closest to; undefined when none. */
export function langOf(tag: string): Lang | undefined {
  const [base, ...rest] = tag.toLowerCase().replace('_', '-').split('-');
  const region = rest.find((r) => r.length === 2);
  const pick = (id: string) => (isLang(id) ? id : undefined);
  if (base === 'es') return pick(!region || region === 'es' ? 'es' : 'es-419') ?? pick('es');
  if (base === 'pt') return pick(region === 'pt' ? 'pt-PT' : 'pt-BR') ?? pick('pt-BR');
  if (base === 'zh') return pick(rest.includes('hant') || ['tw', 'hk', 'mo'].includes(region ?? '') ? 'zh-TW' : 'zh-CN') ?? pick('zh-CN');
  return pick(base);
}

/** The first language for someone new: their browser's, when the app speaks it. */
export const guessLang = (): Lang => {
  const tags = typeof navigator === 'undefined' ? [] : [...(navigator.languages ?? []), navigator.language ?? ''];
  for (const tag of tags) {
    const lang = tag ? langOf(tag) : undefined;
    if (lang) return lang;
  }
  return 'en';
};
