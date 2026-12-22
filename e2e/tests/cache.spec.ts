import { expect, test } from './fixtures';

test("the app's page is asked of the server on every visit, and its built files are kept", async ({
  browser,
  baseURL,
}) => {
  // The service worker fetches a navigation through the same HTTP cache; without it the page's
  // own requests show where the browser took each answer from.
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  const visits: boolean[] = [];
  cdp.on('Network.responseReceived', ({ type, response }) => {
    if (type === 'Document' && new URL(response.url).pathname === '/')
      visits.push(response.fromDiskCache ?? false);
  });

  await page.goto('/');
  await page.goto('about:blank');
  await page.goto('/');
  await page.goto('about:blank');
  await page.goto('/');
  expect(visits).toEqual([false, false, false]);

  for (const path of ['/', '/sw.js', '/manifest.webmanifest']) {
    const answer = await page.request.get(path);
    expect(answer.status(), path).toBe(200);
    expect(answer.headers()['cache-control'], path).toBe('no-cache');
  }
  const script = await page.locator('script[src^="/assets/"]').first().getAttribute('src');
  const built = await page.request.get(script!);
  expect(built.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
  const gone = await page.request.get('/assets/index-gone.js');
  expect(gone.status()).toBe(404);
  expect(gone.headers()['cache-control']).toBe('no-cache');
  await context.close();
});
