// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { choosePageTheme, chooseTheme, isDark, pageAt, useThemeAt } from './theme';

afterEach(() => {
  chooseTheme('system');
  choosePageTheme('projects', 'ponistra');
  choosePageTheme('meetings', 'ponistra');
});

test("a page's own theme holds only at its address, and Ponistra's again elsewhere", () => {
  chooseTheme('light');
  choosePageTheme('projects', 'dark');
  const root = document.documentElement;
  const { rerender, unmount } = renderHook(({ at }) => useThemeAt(at, true), {
    initialProps: { at: '/files' },
  });
  expect(root.dataset.theme).toBe('light');
  rerender({ at: '/workspace' });
  expect(root.dataset.theme).toBe('dark');
  expect(isDark()).toBe(true);
  choosePageTheme('projects', 'ponistra');
  expect(root.dataset.theme).toBe('light');
  choosePageTheme('projects', 'dark');
  rerender({ at: '/d/a-document' });
  expect(root.dataset.theme).toBe('light');
  expect(isDark()).toBe(false);
  unmount();
});

test("a page with Ponistra's theme follows Ponistra's, the system's included", () => {
  chooseTheme('system');
  choosePageTheme('meetings', 'light');
  const { unmount } = renderHook(() => useThemeAt('/workspace/beside', true));
  expect(document.documentElement.dataset.theme).toBeUndefined();
  unmount();
});

test("Projects in either window and a member's meeting have themes of their own", () => {
  expect(pageAt('/workspace', true)).toBe('projects');
  expect(pageAt('/workspace/beside', false)).toBe('projects');
  expect(pageAt('/meet/abc', true)).toBe('meetings');
  expect(pageAt('/meet/abc', false)).toBeNull();
  expect(pageAt('/files', true)).toBeNull();
});
