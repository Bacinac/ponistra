import type { Dictionary } from './dictionaries';
import type { Language } from './index';

const FILES: Record<Language, () => Promise<Dictionary>> = {
  hr: () => import('./hr').then((file) => file.hr),
  en: () => import('./en').then((file) => file.en),
};

export const loaded: Partial<Record<Language, Dictionary>> = {};

export async function load(language: Language): Promise<Dictionary> {
  return (loaded[language] ??= await FILES[language]());
}
