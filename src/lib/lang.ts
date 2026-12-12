import { en } from '../locales/en';
import { tr } from '../locales/tr';

export type Messages = typeof en;
export type StringKey = keyof Messages;

export type Lang = 'en' | 'tr';

/** UI languages: messages (what a translation leaves out is shown in English), the locale used for number formatting, and the name as its own speakers write it. */
export const LANGS: Record<Lang, { messages: Messages; locale: string; name: string }> = {
  en: { messages: en, locale: 'en-US', name: 'English' },
  tr: { messages: { ...en, ...tr }, locale: 'tr-TR', name: 'Türkçe' },
};

/** The first language for someone new: their browser's, when the app speaks it. */
export const guessLang = (): Lang => {
  const asked = (typeof navigator === 'undefined' ? '' : (navigator.language ?? '')).slice(0, 2).toLowerCase();
  return isLang(asked) ? asked : 'en';
};

export const isLang = (x: unknown): x is Lang => typeof x === 'string' && x in LANGS;
