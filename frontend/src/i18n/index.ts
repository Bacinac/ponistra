import { createContext, useContext } from 'react';
import { loaded } from './dictionaries';
import type { MessageKey } from './hr';

/** The stem of a countable word, whose forms stand under `<stem>.one`, `.few` and `.other`, each
 * holding `{count}` where the number goes. */
export type CountKey = {
  [K in MessageKey]: K extends `${infer Stem}.one`
    ? `${Stem}.few` extends MessageKey
      ? `${Stem}.other` extends MessageKey
        ? Stem
        : never
      : never
    : never;
}[MessageKey];

export const LANGUAGES = ['hr', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];
export const LANGUAGE_NAMES: Record<Language, string> = { hr: 'Hrvatski', en: 'English' };

/** The name of a language, written in the interface's language and starting with a capital. */
export function languageName(tag: string, language: Language): string {
  const name = new Intl.DisplayNames([language], { type: 'language' }).of(tag) ?? tag;
  return name.charAt(0).toLocaleUpperCase(language) + name.slice(1);
}
/** The name of a document's locale, written in the interface's language: "en" as American. */
export function localeName(locale: string, language: Language): string {
  return languageName(locale === 'en' ? 'en-US' : locale, language);
}
export interface I18n {
  language: Language;
  setLanguage: (language: Language) => void;
  t: (key: MessageKey) => string;
  /** A count with its word in the form the language takes for it: 1 jezgra, 2 jezgre, 5 jezgri. */
  tCount: (key: CountKey, count: number) => string;
  formatDate: (iso: string) => string;
  /** A moment to the second, as a log records it. */
  formatSecond: (iso: string) => string;
  formatNumber: (value: number) => string;
  /** A sum of money, always to the cent. */
  formatAmount: (value: number) => string;
  /** A measure always to one decimal, so a column of them lines up. */
  formatTenths: (value: number) => string;
  /** A calendar month, given as YYYY-MM. */
  formatMonth: (month: string) => string;
  /** A time of day, as a clock shows it. */
  formatTime: (date: Date) => string;
  /** A day as a calendar heads it: the weekday, the day and the month. */
  formatDay: (date: Date) => string;
  /** A day by its date alone, as a narrow column shows it. */
  formatShortDay: (date: Date) => string;
  /** Days given as YYYY-MM-DD, from the first to the last: one day when they are the same. */
  formatDays: (first: string, last: string) => string;
  /** A span of time in hours, minutes and seconds, as a stopwatch shows it. */
  formatDuration: (milliseconds: number) => string;
}

export function isMessageKey(key: string): key is MessageKey {
  return Object.values(loaded).some((dictionary) => key in dictionary);
}

export const I18nContext = createContext<I18n | null>(null);

export function useI18n(): I18n {
  const context = useContext(I18nContext);
  if (!context) throw new Error('useI18n called outside I18nProvider');
  return context;
}
