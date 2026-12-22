import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { nodeHref } from './helpers/nodes';

/** The least height of a control: 32 px, and 40 px below `sm`, where a finger presses it. */
const least = (width: number) => (width < 640 ? 40 : 32);

/** A control under its least height and a text under 12 px within `scope`, one line each; `main`
 * leaves out the page's own content, which the shell does not draw. */
function undersized(page: Page, scope: 'page' | 'shell', width: number): Promise<string[]> {
  return page.evaluate(
    ({ scope, least }) => {
      const found: string[] = [];
      const shown = (element: Element) => {
        const box = element.getBoundingClientRect();
        return box.width > 1 && box.height > 1 && getComputedStyle(element).visibility !== 'hidden';
      };
      const counted = (element: Element) => scope === 'page' || !element.closest('main');
      const named = (element: Element) =>
        `${element.tagName.toLowerCase()} “${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 40)}”`;
      const controls = document.querySelectorAll(
        'button, a[href], select, input:not([type=checkbox]):not([type=radio]), [role=tab]',
      );
      for (const control of controls) {
        if (!counted(control) || !shown(control)) continue;
        // The calendar's grid sets the height of its events, while their font still counts.
        if (control.closest('[data-dense]')) continue;
        const height = Math.round(control.getBoundingClientRect().height);
        if (height < least) found.push(`${named(control)} ${height} px tall`);
      }
      const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const holder = texts.currentNode.parentElement;
        if (!holder || !texts.currentNode.textContent?.trim()) continue;
        if (!counted(holder) || !shown(holder)) continue;
        const size = parseFloat(getComputedStyle(holder).fontSize);
        if (size < 12) found.push(`${named(holder)} in ${size} px`);
      }
      return [...new Set(found)];
    },
    { scope, least: least(width) },
  );
}

/** A call of the page's own session, its answer read as JSON. */
async function called(page: Page, method: string, path: string, data?: object): Promise<unknown> {
  return page.evaluate(
    async ({ method, path, data }) => {
      const token = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/)?.[1] ?? '';
      const response = await fetch(path, {
        method,
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': token },
        body: data && JSON.stringify(data),
      });
      if (!response.ok) throw new Error(`${method} ${path}: ${response.status}`);
      return response.status === 204 ? null : response.json();
    },
    { method, path, data },
  );
}

type Undo = () => Promise<void>;
type Prepared = { address?: string; undo?: Undo };

/** A folder of its own, out of the reach of what other tests leave in the root, holding a
 * document of the account's own and one shared with someone else, for every kind of row to
 * show; gone again afterwards. */
async function withFolder(page: Page): Promise<Prepared> {
  await page.goto('/');
  type Node = { id: string; kind: string; title: string };
  const made = (data: object) => called(page, 'POST', '/api/nodes', data) as Promise<Node>;
  const folder = await made({ kind: 'folder', title: 'Mjera veličine', parent: null });
  const undo = async () => {
    // Off the folder first: an open folder that is gone asks for itself in vain.
    await page.goto('/');
    await called(page, 'POST', '/api/nodes/trash', { nodes: [folder.id] });
    await called(page, 'POST', '/api/trash/purge', { nodes: [folder.id] });
  };
  try {
    await made({ kind: 'document', title: 'Vlastiti', parent: folder.id });
    const shared = await made({ kind: 'document', title: 'Dijeljeni', parent: folder.id });
    const { user } = (await called(page, 'GET', '/api/auth/session')) as { user: { id: number } };
    const { users } = (await called(page, 'GET', '/api/people')) as { users: { id: number }[] };
    const other = users.find(({ id }) => id !== user.id);
    if (!other) throw new Error('no other user to share a document with');
    await called(page, 'POST', `/api/nodes/${shared.id}/grants`, {
      grantee: { kind: 'user', id: other.id },
      role: 'read',
    });
  } catch (error) {
    await undo();
    throw error;
  }
  return { address: nodeHref(folder), undo };
}

/** A calendar of its own with every kind of event today: a short one, one lasting the day and
 * more than a day's cell shows; gone again afterwards. */
async function withEvents(page: Page): Promise<Prepared> {
  await page.goto('/');
  const { id } = (await called(page, 'POST', '/api/calendar', { name: 'Mjera veličine' })) as {
    id: number;
  };
  const undo = async () => {
    await page.goto('/');
    await called(page, 'DELETE', `/api/calendar/${id}`);
  };
  try {
    const [day, next] = await page.evaluate(() => {
      const today = new Date();
      const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
      return [today, tomorrow].map((each) => each.toLocaleDateString('sv'));
    });
    await called(page, 'POST', '/api/calendar/events', {
      calendar: id,
      summary: 'Cijeli dan',
      all_day: true,
      start: day,
      end: next,
    });
    for (const at of [0, 1, 2, 3, 4])
      await called(page, 'POST', '/api/calendar/events', {
        calendar: id,
        summary: `Kratki ${at}`,
        all_day: false,
        start: `${day}T1${at}:00`,
        end: `${day}T1${at}:10`,
      });
  } catch (error) {
    await undo();
    throw error;
  }
  return { undo };
}

/** A connected account, for its heading to show: one already there, or one disconnected again. */
async function withMailAccount(page: Page): Promise<Prepared> {
  await page.goto('/');
  const { accounts } = (await called(page, 'GET', '/api/mail/accounts')) as {
    accounts: unknown[];
  };
  if (accounts.length) return {};
  const { id } = (await called(page, 'POST', '/api/mail/accounts', {
    address: 'mox@localhost',
    username: 'mox@localhost',
    password: 'moxmoxmox',
    imap: { host: 'mox', port: 1143, security: 'none' },
    smtp: { host: 'mox', port: 1587, security: 'none' },
  })) as { id: number };
  return {
    undo: async () => {
      await called(page, 'DELETE', `/api/mail/accounts/${id}`);
    },
  };
}

const PAGES: {
  address: string;
  scope: 'page' | 'shell';
  ready: (page: Page, width: number) => Locator;
  prepare?: (page: Page) => Promise<Prepared>;
}[] = [
  { address: '/', scope: 'page', ready: (page) => page.getByRole('link', { name: 'Zadaci' }) },
  {
    address: '/help',
    scope: 'page',
    ready: (page) => page.getByRole('link', { name: 'Danas', exact: true }),
  },
  {
    address: '/documents',
    scope: 'page',
    prepare: withFolder,
    ready: (page) => page.getByRole('row', { name: /Dijeljeni/ }),
  },
  {
    address: '/calendar/month',
    scope: 'page',
    prepare: withEvents,
    // Today holds more events than a cell shows, whatever else the account keeps.
    ready: (page) => page.getByRole('button', { name: /^\+\d+$/ }).first(),
  },
  {
    address: '/calendar/week',
    scope: 'page',
    prepare: withEvents,
    ready: (page) => page.getByRole('button', { name: /Kratki 0/ }),
  },
  {
    address: '/tasks',
    scope: 'shell',
    ready: (page) => page.getByRole('main'),
  },
  {
    address: '/mail',
    scope: 'shell',
    prepare: withMailAccount,
    // A phone keeps the accounts in the drawer, out of sight.
    ready: (page, width) =>
      width < 640
        ? page.getByRole('main')
        : page.getByRole('region', { name: 'mox@localhost', exact: true }),
  },
  {
    address: '/settings',
    scope: 'shell',
    ready: (page) => page.getByRole('main'),
  },
];

for (const width of [390, 1440]) {
  test.describe(`${width} px wide`, () => {
    test.use({ viewport: { width, height: 900 } });

    for (const { address, scope, ready, prepare } of PAGES) {
      test(`${address}: every control at least ${least(width)} px tall, every text at least 12 px`, async ({
        page,
      }) => {
        const prepared = await prepare?.(page);
        try {
          await page.goto(prepared?.address ?? address);
          await expect(ready(page, width)).toBeVisible();
          await expect(page.getByText('Učitavanje…')).toHaveCount(0);
          await expect(page.getByRole('button', { name: /^Račun / })).toBeVisible();
          await expect(
            page.getByRole('button', { name: 'Izgovorite naredbu ili bilješku' }),
          ).toBeVisible();
          await expect.poll(() => undersized(page, scope, width)).toEqual([]);
        } finally {
          await prepared?.undo?.();
        }
      });
    }
  });
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 900 } });

  test('the folders drawn over the page keep the least size', async ({ page }) => {
    await page.goto('/documents');
    await page.getByRole('button', { name: 'Mape', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect.poll(() => undersized(page, 'page', 390)).toEqual([]);
  });
});
