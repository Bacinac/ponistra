import { en } from './en';
import { hr, type MessageKey } from './hr';
import type { Language } from './index';

export type Dictionary = Record<MessageKey, string>;

/** The application carries every language from its start. A page a machine serves swaps this
 * module for `dictionaries.page.ts` (`oneLanguage` in `vite.page.ts`). */
export const loaded: Partial<Record<Language, Dictionary>> = { hr, en };

export function load(language: Language): Promise<Dictionary> {
  return Promise.resolve(loaded[language]!);
}
