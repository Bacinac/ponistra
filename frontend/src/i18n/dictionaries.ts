import type { MessageKey } from './hr';
import type { Language } from './index';

export type Dictionary = Record<MessageKey, string>;

/** Each language is a chunk of its own, which a page loads only once it is chosen. */
const FILES: Record<Language, () => Promise<Dictionary>> = {
  hr: () => import('./hr').then((file) => file.hr),
  en: () => import('./en').then((file) => file.en),
};

export const loaded: Partial<Record<Language, Dictionary>> = {};

export async function load(language: Language): Promise<Dictionary> {
  return (loaded[language] ??= await FILES[language]());
}
