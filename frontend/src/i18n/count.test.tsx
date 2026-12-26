// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, test } from 'vitest';
import { useI18n, type Language } from './index';
import { I18nProvider } from './provider';

function counted(language: Language) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <I18nProvider unchosen={language}>{children}</I18nProvider>
  );
  localStorage.removeItem('ponistra.language');
  return renderHook(() => useI18n(), { wrapper }).result.current.tCount;
}

test('a count takes the form its language gives that number', () => {
  const hr = counted('hr');
  expect([1, 2, 5, 11, 21, 22, 25].map((days) => hr('sites.dhcp.days', days))).toEqual([
    '1 dan',
    '2 dana',
    '5 dana',
    '11 dana',
    '21 dan',
    '22 dana',
    '25 dana',
  ]);
  expect([1, 2, 4, 5, 21].map((cores) => hr('machine.cores', cores))).toEqual([
    '1 jezgra',
    '2 jezgre',
    '4 jezgre',
    '5 jezgri',
    '21 jezgra',
  ]);
  const en = counted('en');
  expect([1, 2, 21].map((days) => en('sites.dhcp.days', days))).toEqual([
    '1 day',
    '2 days',
    '21 days',
  ]);
});
