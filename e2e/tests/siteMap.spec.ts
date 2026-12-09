import { expect, test } from './fixtures';

test.use({ administrator: true });

const PRD = '7d4b0f9e-58a3-4d7b-9a8e-3b1f0c2d9e10';
const SITE = {
  id: 3,
  name: 'Kuća',
  revision: 2,
  changed_at: '2026-12-05T10:00:00Z',
  domain: 'home.arpa',
  zone: '',
  email: '',
  tunnel: null,
  ipv6: false,
  routed_elsewhere: false,
  machines: [{ computer: PRD, priority: 150 }],
  ports: [{ computer: PRD, mac: 'aa:00:00:00:00:01', role: 'trunk' }],
  segments: [
    {
      name: 'lan',
      vlan: 0,
      subnet: '192.168.1.0/24',
      gateway: '192.168.1.1',
      addresses: { [PRD]: '192.168.1.252' },
      trust: 'all',
      dhcp: null,
    },
  ],
  devices: [
    { name: 'nvr', mac: 'cc:00:00:00:00:01', segment: 'lan', address: '', everywhere: false },
  ],
  names: [],
  blocked: [],
  services: [],
  forwards: [],
  floating: [],
  witnesses: [],
};
const MAP = {
  nodes: [
    { id: 'internet', kind: 'internet', name: '', state: 'ok' },
    { id: 'upstream', kind: 'upstream', name: '', state: 'ok', addresses: ['192.168.100.1'] },
    {
      id: 'prd',
      kind: 'machine',
      name: 'Prd',
      state: 'ok',
      url: `/computers/${PRD}`,
      router: true,
      role: 'active',
      wan: '192.168.100.5/24',
      addresses: ['192.168.1.252'],
      floating: ['192.168.1.1'],
    },
    {
      id: 'lan',
      kind: 'segment',
      name: 'lan',
      state: 'ok',
      vlan: 0,
      subnet: '192.168.1.0/24',
      addresses: ['192.168.1.1'],
    },
    {
      id: 'konoba',
      kind: 'guest',
      name: 'Konoba',
      state: 'critical',
      url: `/computers/${PRD}/guests/konoba`,
      addresses: ['192.168.1.105'],
      containers: 4,
    },
    {
      id: 'nvr',
      kind: 'device',
      name: 'nvr',
      state: 'ok',
      mac: 'cc:00:00:00:00:01',
      addresses: ['192.168.1.20'],
    },
    {
      id: 'tv',
      kind: 'stranger',
      name: 'tv-living',
      state: 'ok',
      mac: 'dd:00:00:00:00:01',
      segment: 'lan',
      addresses: ['192.168.1.150'],
    },
  ],
  edges: [
    { id: 'a', source: 'internet', target: 'upstream' },
    { id: 'b', source: 'upstream', target: 'prd' },
    { id: 'c', source: 'prd', target: 'lan' },
    { id: 'd', source: 'lan', target: 'konoba' },
    { id: 'e', source: 'lan', target: 'nvr' },
    { id: 'f', source: 'lan', target: 'tv' },
  ],
};

test('the site map draws the network left to right and a stranger becomes a device', async ({
  page,
}) => {
  await page.route('**/api/network/sites', (route) =>
    route.fulfill({ json: { sites: [SITE], computers: [{ id: PRD, name: 'prd' }] } }),
  );
  await page.route('**/api/network/sites/3/map', (route) => route.fulfill({ json: MAP }));
  await page.goto('/computers/sites/3');
  await page.getByRole('tab', { name: 'Karta' }).click();
  const map = page.getByLabel('Karta', { exact: true }).locator('.react-flow');
  const box = (name: string) =>
    map.locator('.react-flow__node').filter({ hasText: name }).first().boundingBox();
  await expect(map.getByText('Konoba')).toBeVisible();
  await expect(map.getByText('192.168.100.5/24')).toBeVisible();
  const [internet, router, segment, guest] = await Promise.all(
    ['Internet', 'Prd', 'Segment', 'Konoba'].map(box),
  );
  expect(internet!.x).toBeLessThan(router!.x);
  expect(router!.x).toBeLessThan(segment!.x);
  // A segment is a frame around what stands on it.
  expect(guest!.x).toBeGreaterThan(segment!.x);
  expect(guest!.x + guest!.width).toBeLessThan(segment!.x + segment!.width);
  expect(guest!.y + guest!.height).toBeLessThan(segment!.y + segment!.height);
  await map.getByText('tv-living').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('MAC adresa')).toHaveValue('dd:00:00:00:00:01');
  await dialog.getByRole('button', { name: 'Dodaj' }).click();
  await expect(page.getByRole('tab', { name: 'Uređaji 2' })).toBeVisible();
});
