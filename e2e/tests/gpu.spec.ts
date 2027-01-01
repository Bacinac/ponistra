import { expect, test } from './fixtures';

test.use({ administrator: true, hasTouch: true });

test('GPU charts keep one-line headings and legends and show bar readings on demand', async ({
  page,
}) => {
  const id = 'abce8708-110d-4fac-ae5a-e2e436ac28a5';
  const at = new Date().toISOString();
  const machine = {
    hostname: 'studio',
    os: { name: 'Ponistra OS', version: '0.2.241', variant: 'base' },
    hardware: { cpus: 8, memory: 32e9 },
    security: {},
  };
  const computer = {
    id,
    name: 'studio',
    title: 'Studio',
    agent: machine.os.version,
    connected: true,
    seen_at: at,
    enrolled_at: at,
    left_at: null,
    replaced_by: null,
    facts: { machine },
    alerts: [],
    ignored: {},
    quiet_guests: [],
    managers: [],
    persons: [],
    openings: [],
  };
  const model = 'NVIDIA GeForce RTX 3060';
  const pci = '0000:01:00.0';
  const total = { gpu: 83.7, encode: 92.3, decode: 96.5, vram: 11e9, capacity: 12884901888 };
  const values = { cpu: 1, memory: 6e9, read: 0, write: 0, receive: 0, send: 0 };
  const data = {
    '': { computers: [computer], orphaned: [], codes: [], order: [], taskbar: [] },
    [id]: computer,
    [id + '/agent/v1/machine']: machine,
    [id + '/agent/v1/alerts']: [],
    [id + '/agent/v1/guests']: [],
    [id + '/agent/v1/transfer/standby']: [],
    [id + '/agent/v1/guest-resources']: {
      cpu: { machine: 8, assigned: 0, guaranteed: 0, overcommitted: false },
      memory: { machine: 32e9, guests: 30e9, assigned: 0, guaranteed: 0, overcommitted: false },
    },
    [id + '/agent/v1/pressure']: {
      at,
      guests: [],
      gpus: [{ pci, at, model, total, consumers: [] }],
    },
    [id + '/agent/v1/pressure/history']: {
      step: 60,
      points: [{ at, values, gpus: { [pci]: total } }],
    },
  };
  await page.route('**/api/containers/all?computer=' + id, (route) =>
    route.fulfill({ json: { hosts: [] } }),
  );
  await page.route('**/api/computers**', (route) => {
    const key = new URL(route.request().url()).pathname.replace(/^\/api\/computers\/?/, '');
    return key in data ? route.fulfill({ json: data[key] }) : route.fallback();
  });
  await page.goto('/computers/' + id);
  const headings = page.getByRole('heading', { name: new RegExp(model) });
  await expect(headings).toHaveCount(2);
  await expect(headings.filter({ hasText: 'GB' })).toHaveCount(0);
  await expect(page.getByText(/^11[.,]00 GB$/)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1568, 1366, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() =>
        headings.evaluateAll((items) =>
          items.every((heading) => {
            const card = heading.closest('section')!;
            const legend = card.querySelector<HTMLElement>('[class~="@container/legend"] > div')!;
            const label = heading.firstElementChild ?? heading;
            return (
              heading.clientHeight <= Math.ceil(parseFloat(getComputedStyle(heading).lineHeight)) &&
              label.scrollWidth <= label.clientWidth &&
              legend.scrollWidth <= legend.clientWidth &&
              legend.clientHeight <= Math.ceil(parseFloat(getComputedStyle(legend).lineHeight)) &&
              legend.getBoundingClientRect().top - card.getBoundingClientRect().top <= 49
            );
          }),
        ),
      )
      .toBe(true);
  }
  const bar = page.getByRole('img', { name: / · .*11[.,]00 GB$/ });
  const reading = page.getByText(/ · .*11[.,]00 GB$/);
  await expect(bar).toHaveText('');
  await expect(reading).toHaveCount(0);
  await bar.hover();
  await expect(reading).toBeInViewport({ ratio: 1 });
  await page.mouse.move(0, 0);
  await expect(reading).toHaveCount(0);
  await bar.tap();
  await expect(reading).toBeInViewport({ ratio: 1 });
  await headings.last().tap();
  await expect(reading).toHaveCount(0);
});
