import { en } from '../locales/en';

export type Messages = typeof en;
export type StringKey = keyof Messages;

/** One language: the name as its own speakers write it, the locale numbers are written in, and where its strings live. */
type Entry = { name: string; locale: string; load: () => Promise<Partial<Messages>> };

const from = (m: Promise<{ default: Partial<Messages> }>) => m.then((x) => x.default);

// Each language is its own chunk: only the one in use is fetched. A regional one (es-419, pt-PT) is the main
// language with a few words changed, so it is a small file.
const ENTRIES = {
  en: { name: 'English', locale: 'en-US', load: async () => ({}) },
  tr: { name: 'Türkçe', locale: 'tr-TR', load: () => from(import('../locales/tr')) },
  de: { name: 'Deutsch', locale: 'de-DE', load: () => from(import('../locales/de')) },
  fr: { name: 'Français', locale: 'fr-FR', load: () => from(import('../locales/fr')) },
  es: { name: 'Español (España)', locale: 'es-ES', load: () => from(import('../locales/es')) },
  'es-419': { name: 'Español (Latinoamérica)', locale: 'es-MX', load: () => from(import('../locales/es-419')) },
  'pt-BR': { name: 'Português (Brasil)', locale: 'pt-BR', load: () => from(import('../locales/pt-BR')) },
  'pt-PT': { name: 'Português (Portugal)', locale: 'pt-PT', load: () => from(import('../locales/pt-PT')) },
  nl: { name: 'Nederlands', locale: 'nl-NL', load: () => from(import('../locales/nl')) },
  it: { name: 'Italiano', locale: 'it-IT', load: () => from(import('../locales/it')) },
  pl: { name: 'Polski', locale: 'pl-PL', load: () => from(import('../locales/pl')) },
  cs: { name: 'Čeština', locale: 'cs-CZ', load: () => from(import('../locales/cs')) },
  sk: { name: 'Slovenčina', locale: 'sk-SK', load: () => from(import('../locales/sk')) },
  uk: { name: 'Українська', locale: 'uk-UA', load: () => from(import('../locales/uk')) },
  ru: { name: 'Русский', locale: 'ru-RU', load: () => from(import('../locales/ru')) },
  'zh-CN': { name: '简体中文', locale: 'zh-CN', load: () => from(import('../locales/zh-CN')) },
  ja: { name: '日本語', locale: 'ja-JP', load: () => from(import('../locales/ja')) },
  ko: { name: '한국어', locale: 'ko-KR', load: () => from(import('../locales/ko')) },
  th: { name: 'ไทย', locale: 'th-TH', load: () => from(import('../locales/th')) },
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

/** Fetches a language's strings; until it has finished the app shows English. Safe to call again. */
export function loadLang(lang: Lang): Promise<void> {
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
