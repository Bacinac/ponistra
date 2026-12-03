import type { Page, WebSocketRoute } from '@playwright/test';
import { expect, test } from './fixtures';

// Chromium's own microphone and a screen granted without asking, as the seat's policy grants it.
test.use({
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
});

const BRIDGE = 'ws://127.0.0.1:8180/v1/seat/help/bridge**';

async function meetingMade(page: Page): Promise<string> {
  await page.goto('/');
  return page.evaluate(async () => {
    await fetch('/api/auth/session');
    const token = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/)?.[1] ?? '';
    const response = await fetch('/api/meetings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': token },
      body: JSON.stringify({ title: 'thinkpad-e14' }),
    });
    if (!response.ok) throw new Error(`POST /api/meetings: ${response.status}`);
    return (await response.json()).id as string;
  });
}

/** Counts the page's asks for the screen. */
async function counted(page: Page) {
  await page.addInitScript(() => {
    const asked = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
    (window as unknown as { screens: number }).screens = 0;
    navigator.mediaDevices.getDisplayMedia = (options) => {
      (window as unknown as { screens: number }).screens++;
      return asked(options);
    };
  });
  return () => page.evaluate(() => (window as unknown as { screens: number }).screens);
}

test('the workstation’s help meeting shares the screen at once while the bridge is open and leaves as it ends', async ({
  page,
}) => {
  const id = await meetingMade(page);
  const said: string[] = [];
  let bridge: WebSocketRoute | undefined;
  let address = '';
  await page.routeWebSocket(BRIDGE, (route) => {
    bridge = route;
    address = route.url();
    route.onMessage((text) => said.push(String(text)));
  });
  await page.goto(`/meet/${id}?help=h1`);
  await expect(page.getByRole('status')).toHaveText('Vaš je zaslon podijeljen', {
    timeout: 30_000,
  });
  expect(new URL(address).searchParams.get('id')).toBe('h1');
  expect(said).toEqual(['{"cmd":"sharing"}']);
  await expect(page.getByRole('button', { name: 'Pridruži se' })).toHaveCount(0);

  bridge!.send(JSON.stringify({ event: 'end', ended_by: 'ponistra', reason: 'Ponistra ended it' }));
  await bridge!.close({ code: 1000 });
  await expect(page.getByRole('status')).toHaveText('Pomoć na daljinu je završila');
  await expect(page.getByRole('button', { name: 'Zaustavi dijeljenje' })).toHaveCount(0);
});

test('the person stopping the share tells the bridge, and a bridge refused never shares', async ({
  page,
}) => {
  const screens = await counted(page);
  const id = await meetingMade(page);
  const said: string[] = [];
  let refusing = false;
  await page.routeWebSocket(BRIDGE, (route) => {
    if (refusing) void route.close({ code: 1008, reason: 'no allowed remote help of that id' });
    else route.onMessage((text) => said.push(String(text)));
  });
  await page.goto(`/meet/${id}?help=h2`);
  await expect(page.getByRole('status')).toHaveText('Vaš je zaslon podijeljen', {
    timeout: 30_000,
  });
  await page.getByRole('button', { name: 'Zaustavi dijeljenje' }).click();
  await expect(page.getByRole('status')).toHaveText('Pomoć na daljinu je završila');
  expect(said).toEqual(['{"cmd":"sharing"}', '{"cmd":"stopped"}']);

  refusing = true;
  await page.goto(`/meet/${id}?help=h3`);
  await expect(page.getByRole('status')).toHaveText('Pomoć na daljinu je završila');
  expect(await screens()).toBe(0);
});

test('a screen the browser refuses before it takes the policy is asked again each second', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const asked = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
    let refused = 0;
    navigator.mediaDevices.getDisplayMedia = (options) =>
      refused++ < 2
        ? Promise.reject(new DOMException('Permission denied', 'NotAllowedError'))
        : asked(options);
  });
  const id = await meetingMade(page);
  await page.routeWebSocket(BRIDGE, () => undefined);
  await page.goto(`/meet/${id}?help=h4`);
  await expect(page.getByRole('status')).toHaveText('Vaš je zaslon podijeljen', {
    timeout: 30_000,
  });
});
