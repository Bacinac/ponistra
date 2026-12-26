// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, test } from 'vitest';
import { EmbeddedHelp, type HelpFiles, type HelpPlace } from './helpEmbedded';
import { HelpKeyed } from './helpKey';
import { screenArticle } from './helpScreens';
import { I18nProvider } from './i18n/provider';

afterEach(cleanup);

globalThis.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  addEventListener() {},
  removeEventListener() {},
})) as unknown as typeof matchMedia;

const written = (title: string, body: string) =>
  `# ${title}\n\nWhat it is for.\n\n## How to use it\n\n${body}\n`;

const FILES: HelpFiles = {
  section: 'computers',
  records: {
    'help/computers/machine.json': {
      order: 10,
      audience: 'everyone',
      covers: ['route:/computers/:id'],
    },
    'help/computers/guests.json': {
      order: 20,
      audience: 'admin',
      covers: ['route:/computers/:id/guests', 'route:/computers/:id/guests/:name'],
    },
    'help/computers/wifi.json': {
      order: 30,
      audience: 'everyone',
      covers: ['seat:/settings/network'],
    },
  },
  texts: {
    'help/computers/machine.en.md': written(
      "The machine's page",
      'Press {k:F1} on {t:machine.page.guests}, see [guests](help:computers/guests), [mail](/mail) or [mail help](help:mail/reading).\n\n![The page](shot:machine-page)',
    ),
    'help/computers/machine.hr.md': written('Stranica stroja', 'Tekst.'),
    'help/computers/guests.en.md': written('Guests', 'Text.'),
    'help/computers/guests.hr.md': written('Gosti', 'Tekst.'),
    'help/computers/wifi.en.md': written('Wi-Fi', 'Text.'),
    'help/computers/wifi.hr.md': written('Wi-Fi', 'Tekst.'),
  },
};

function shown(place: HelpPlace, at: string) {
  const router = createMemoryRouter(
    [
      {
        element: <HelpKeyed />,
        children: [
          { path: '/', element: <p>page</p> },
          { path: '/guests/:name', element: <p>guests</p> },
          { path: '/settings/network', element: <p>network</p> },
          {
            path: '/help/:section?/:article?',
            element: <EmbeddedHelp place={place} files={FILES} />,
          },
        ],
      },
    ],
    { initialEntries: [at] },
  );
  render(
    <I18nProvider unchosen="en">
      <RouterProvider router={router} />
    </I18nProvider>,
  );
  return router;
}

test('F1 opens the most particular screen of those a path falls under', () => {
  const screens = [
    { path: '/computers/*', article: 'computers/computers' },
    { path: '/computers/:id', article: 'computers/machine' },
    { path: '/computers/:id/guests', article: 'computers/machine-guests' },
    { path: '/computers/alarms', article: 'computers/alarms' },
  ];
  expect(screenArticle(screens, '/computers/7/guests')).toBe('computers/machine-guests');
  expect(screenArticle(screens, '/computers/alarms')).toBe('computers/alarms');
  expect(screenArticle(screens, '/computers/7')).toBe('computers/machine');
  expect(screenArticle(screens, '/computers/containers/a/b/c/d')).toBe('computers/computers');
  expect(screenArticle(screens, '/mail')).toBeNull();
});

test("the machine's page carries the section's articles, for administrators too", async () => {
  shown('machine', '/help/computers/machine');
  expect(await screen.findByRole('heading', { level: 1, name: "The machine's page" })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Guests' })).toBeTruthy();
  const body = document.querySelector('.ponistra-help')!;
  expect(body.querySelector('kbd')?.textContent).toBe('F1');
  expect(body.querySelector('strong')?.textContent).toBe('Guests');
  expect(screen.getByRole('link', { name: 'guests' }).getAttribute('href')).toBe(
    '/help/computers/guests',
  );
  expect(screen.queryByRole('link', { name: 'mail' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'mail help' })).toBeNull();
  expect(body.textContent).toContain('mail help');
  expect(body.querySelector('img')).toBeNull();
});

test('the seat screen leaves out what is for administrators', async () => {
  shown('seat', '/help');
  expect(await screen.findAllByRole('link', { name: "The machine's page" })).toHaveLength(2);
  expect(screen.queryByRole('link', { name: 'Guests' })).toBeNull();
});

test("F1 opens the article about the screen, under the machine's route in Computers", async () => {
  const router = shown('machine', '/guests/web-1');
  fireEvent.keyDown(window, { key: 'F1' });
  expect(await screen.findByRole('heading', { level: 1, name: 'Guests' })).toBeTruthy();
  fireEvent.click(screen.getByRole('link', { name: 'Close' }));
  expect(router.state.location.pathname).toBe('/guests/web-1');
});

test("F1 on the seat opens the article covering the seat's page", async () => {
  shown('seat', '/settings/network');
  fireEvent.keyDown(window, { key: 'F1' });
  expect(await screen.findByRole('heading', { level: 1, name: 'Wi-Fi' })).toBeTruthy();
});
