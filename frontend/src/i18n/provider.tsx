import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { load, loaded } from './dictionaries';
import { I18nContext, LANGUAGES, type I18n, type Language } from './index';

const LOCALES: Record<Language, string> = { hr: 'hr-HR', en: 'en-GB' };
const STORAGE_KEY = 'ponistra.language';

function storedLanguage(unchosen: Language): Language {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return LANGUAGES.find((language) => language === stored) ?? unchosen;
  } catch {
    return unchosen;
  }
}

export function I18nProvider({
  children,
  unchosen = 'hr',
}: {
  children: ReactNode;
  unchosen?: Language;
}) {
  const [chosen, setChosen] = useState<Language>(() => storedLanguage(unchosen));
  const [arrived, setArrived] = useState<Language | null>(null);

  useEffect(() => {
    if (loaded[chosen]) return;
    let asked = true;
    load(chosen).then(
      () => {
        if (asked) setArrived(chosen);
      },
      (error: unknown) => {
        // Thrown within a render, so a language that cannot load takes the page down in sight.
        setArrived(() => {
          throw error;
        });
      },
    );
    return () => {
      asked = false;
    };
  }, [chosen]);

  const setLanguage = useCallback((next: Language) => {
    setChosen(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Blocked storage only costs remembering the choice across visits.
    }
  }, []);

  // A language still on its way leaves the one before it on the screen.
  const language = loaded[chosen] ? chosen : arrived;
  if (!language) return null;
  return (
    <Translated language={language} setLanguage={setLanguage}>
      {children}
    </Translated>
  );
}

function Translated({
  children,
  language,
  setLanguage,
}: {
  children: ReactNode;
  language: Language;
  setLanguage: (language: Language) => void;
}) {
  useEffect(() => {
    document.documentElement.lang = language;
    const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (manifest) {
      manifest.href =
        language === 'hr' ? '/manifest.webmanifest' : `/manifest.${language}.webmanifest`;
    }
  }, [language]);

  const value = useMemo<I18n>(() => {
    const dateTime = new Intl.DateTimeFormat(LOCALES[language], {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    const second = new Intl.DateTimeFormat(LOCALES[language], {
      dateStyle: 'short',
      timeStyle: 'medium',
    });
    const number = new Intl.NumberFormat(LOCALES[language]);
    const amount = new Intl.NumberFormat(LOCALES[language], {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const tenths = new Intl.NumberFormat(LOCALES[language], {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    const month = new Intl.DateTimeFormat(LOCALES[language], { month: 'long', year: 'numeric' });
    const time = new Intl.DateTimeFormat(LOCALES[language], { timeStyle: 'short' });
    const day = new Intl.DateTimeFormat(LOCALES[language], {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
    const two = new Intl.NumberFormat(LOCALES[language], { minimumIntegerDigits: 2 });
    const days = new Intl.DateTimeFormat(LOCALES[language], { dateStyle: 'medium' });
    const shortDay = new Intl.DateTimeFormat(LOCALES[language], {
      day: 'numeric',
      month: 'numeric',
    });
    const plural = new Intl.PluralRules(LOCALES[language]);
    const local = (given: string) => {
      const [year, at, date] = given.split('-').map(Number);
      return new Date(year, at - 1, date);
    };
    return {
      language,
      setLanguage,
      t: (key) => loaded[language]![key],
      tCount: (key, count) => {
        const form = plural.select(count);
        const chosen = form === 'one' || form === 'few' ? form : 'other';
        return loaded[language]![`${key}.${chosen}`].replace('{count}', number.format(count));
      },
      formatDate: (iso) => dateTime.format(new Date(iso)),
      formatSecond: (iso) => second.format(new Date(iso)),
      formatNumber: (value) => number.format(value),
      formatAmount: (value) => amount.format(value),
      formatTenths: (value) => tenths.format(value),
      formatMonth: (given) => {
        const [year, at] = given.split('-').map(Number);
        return month.format(new Date(year, at - 1, 1));
      },
      formatTime: (date) => time.format(date),
      formatDay: (date) => day.format(date),
      formatShortDay: (date) => shortDay.format(date),
      formatDays: (first, last) => days.formatRange(local(first), local(last)),
      formatDuration: (milliseconds) => {
        const seconds = Math.floor(milliseconds / 1000);
        return [
          number.format(Math.floor(seconds / 3600)),
          two.format(Math.floor(seconds / 60) % 60),
          two.format(seconds % 60),
        ].join(':');
      },
    };
  }, [language, setLanguage]);

  return <I18nContext value={value}>{children}</I18nContext>;
}
