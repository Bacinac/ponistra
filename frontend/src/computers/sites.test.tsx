// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { open, serve } from '../testing';

const PRD = '7d4b0f9e-58a3-4d7b-9a8e-3b1f0c2d9e10';
const LIST = { computers: [], orphaned: [], codes: [], can_add: true, order: [], taskbar: [] };

const site = {
  id: 3,
  name: 'Kuća',
  revision: 2,
  changed_at: '2026-12-05T10:00:00Z',
  connectors: [],
  outdated: [],
  unpointed: [],
  delivered: [{ computer: PRD, revision: 2, error: '' }],
  speed: null,
  domain: 'home.arpa',
  zone: 'example.org',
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
    {
      name: 'nvr',
      mac: 'cc:00:00:00:00:01',
      segment: 'lan',
      address: '192.168.1.20',
      everywhere: false,
    },
  ],
  names: [],
  blocked: [],
  services: [
    {
      name: 'nvr.example.org',
      kind: 'web',
      target: 'nvr',
      port: 443,
      scheme: '',
      reach: 'home',
      no_chunk: false,
    },
  ],
  forwards: [],
  floating: [],
  witnesses: [],
};

/** The server's side of the site: each PUT is kept, with what the server adds after it. */
const NOTHING_ENDS = { domain: null, certificates: [], missing: [], unread: [], outdated: [] };

function kept(given: object, sent: Record<string, unknown>[], after = {}) {
  let now = given as Record<string, unknown>;
  return {
    'GET /api/network/sites': () => ({ sites: [now], computers: [{ id: PRD, name: 'prd' }] }),
    'GET /api/network/sites/3/expiry': () => NOTHING_ENDS,
    'PUT /api/network/sites/3': async (request: Request) => {
      const doc = (await request.json()) as Record<string, unknown>;
      sent.push(doc);
      now = { ...now, ...doc, revision: (now.revision as number) + 1, ...after };
      return { site: now };
    },
  };
}

test('a router draft opens without delivering a network and separates incomplete observations', async () => {
  const live: Record<string, unknown>[] = [];
  const draft = {
    id: 7,
    revision: 1,
    model: { ...site, machines: [], ports: [], routed_elsewhere: true },
    ethernet: [
      { name: 'eth0', pci: '0000:01:00.0', mac: '02:00:00:00:00:01', lan: true, unused: false },
      { name: 'eth1', pci: '0000:02:00.0', mac: '02:00:00:00:00:01', lan: false, unused: true },
    ],
    wan: '0000:02:00.0',
    observations: [],
    vlans: [30],
    review: [
      { name: 'Radio', address: '192.0.2.19', mac: '', source: 'service', problem: 'noMac' },
    ],
  };
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/computers': () => ({ ...LIST, can_add: true }),
    'GET /api/containers/all': () => ({ hosts: [] }),
    ...kept(site, live),
    'GET /api/network/drafts': () => ({ drafts: [{ id: 7, name: site.name }] }),
    'GET /api/network/drafts/7': () => draft,
  });
  const { user } = open('/computers/sites/drafts?draft=7', { is_admin: true });
  expect(await screen.findByText(/Postojeći LAN.*eth0/)).toBeTruthy();
  expect(screen.getByText(/Predloženi WAN.*eth1/)).toBeTruthy();
  expect(screen.getByText('Zajednička MAC adresa')).toBeTruthy();
  expect(await screen.findByText(/VLAN-ovi bez segmenta/)).toBeTruthy();
  await user.click(screen.getByRole('tab', { name: 'Za provjeru 1' }));
  expect(screen.getByText(/Radio.*Nedostaje MAC/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Preuzmite usmjeravanje' })).toBeNull();
  expect(live).toHaveLength(0);
});

test('a device changed in its row is saved at once, what points at it following', async () => {
  const sent: Record<string, unknown>[] = [];
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/computers': () => LIST,
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/network/sites/3/map': () => ({
      view: 'logical',
      nodes: [],
      edges: [],
      connectors: [],
      outdated: [],
    }),
    ...kept(
      {
        ...site,
        names: [{ name: 'kamera.home.arpa', address: '192.168.1.20' }] as never,
        witnesses: [{ address: '192.168.1.20', segment: 'lan' }] as never,
      },
      sent,
      {
        delivered: [{ computer: PRD, revision: 2, error: 'no trunk' }],
        unpointed: [{ name: 'nvr.example.org', error: 'elsewhere' }],
      },
    ),
  });
  const { user } = open('/computers/sites/3', { is_admin: true });
  await user.click(await screen.findByRole('tab', { name: /^Uređaji/ }));
  expect(screen.queryByRole('button', { name: 'Spremi' })).toBeNull();
  const name = screen.getByLabelText('Naziv: nvr');
  await user.clear(name);
  await user.type(name, 'snimac');
  expect(sent).toEqual([]);
  await user.keyboard('{Enter}');
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({
    name: 'Kuća',
    devices: [{ name: 'snimac' }],
    services: [{ target: 'snimac', port: 443 }],
  });
  expect(sent[0]).not.toHaveProperty('revision');
  expect(await screen.findByText('prd: no trunk')).toBeTruthy();
  expect(screen.getByText(/nvr.example.org: vodi na drugu adresu/)).toBeTruthy();
  expect(screen.getByText('Objave · nvr.example.org: nvr → snimac')).toBeTruthy();

  await user.selectOptions(screen.getByLabelText('Stalna adresa: snimac'), '192.168.1.21');
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]).toMatchObject({
    devices: [{ name: 'snimac', address: '192.168.1.21' }],
    services: [{ target: 'snimac' }],
    names: [{ name: 'kamera.home.arpa', address: 'snimac' }],
    witnesses: [{ address: '192.168.1.21' }],
  });
  expect(
    await screen.findByText('DNS imena · kamera.home.arpa: 192.168.1.20 → snimac'),
  ).toBeTruthy();
  expect(screen.getByText('Svjedoci: 192.168.1.20 → 192.168.1.21')).toBeTruthy();
});

test('a computer behind its site is shown waiting until it holds the newest', async () => {
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/computers': () => LIST,
    'GET /api/containers/all': () => ({ hosts: [] }),
    ...kept({ ...site, delivered: [{ computer: PRD, revision: 1, error: '' }] }, []),
  });
  open('/computers/sites/3', { is_admin: true });
  expect(await screen.findByText('Čeka računala: prd')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('the tunnel is sent with its secret once and then only kept', async () => {
  const sent: Record<string, unknown>[] = [];
  const tunnel = { account_tag: 'a'.repeat(32), tunnel_id: '6f1d2c3e-1111-4222-8333-444455556666' };
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/computers': () => LIST,
    'GET /api/containers/all': () => ({ hosts: [] }),
    ...kept({ ...site, tunnel: { ...tunnel, secret: true } as never }, sent),
  });
  const { user } = open('/computers/sites/3', { is_admin: true });
  await user.click(await screen.findByRole('tab', { name: /^Objava/ }));
  const email = within(screen.getByRole('region', { name: 'E-adresa za certifikate' }));
  await user.click(email.getByRole('button', { name: 'Uredi' }));
  await user.type(email.getByRole('textbox', { name: 'E-adresa za certifikate' }), 'a@example.org');
  await user.click(email.getByRole('button', { name: 'Spremi' }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(email.queryByRole('textbox')).toBeNull();
  expect(sent[0]).toMatchObject({ email: 'a@example.org', tunnel: { ...tunnel, secret: true } });
  expect(sent[0].tunnel).not.toHaveProperty('tunnel_secret');

  await user.click(screen.getByRole('button', { name: new RegExp(tunnel.tunnel_id) }));
  const dialog = await screen.findByRole('dialog');
  const secret = within(dialog).getByLabelText('Tajna tunela');
  expect(secret).toHaveProperty('value', '••••••••');
  expect(within(dialog).getByRole('button', { name: 'Spremi' })).toHaveProperty('disabled', true);
  await user.clear(secret);
  await user.type(secret, 'bmV3c2VjcmV0bmV3c2VjcmV0');
  await user.click(within(dialog).getByRole('button', { name: 'Spremi' }));
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1].tunnel).toMatchObject({ ...tunnel, tunnel_secret: 'bmV3c2VjcmV0bmV3c2VjcmV0' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

test('a new site is made by its name and opens with everything else', async () => {
  const sent: unknown[] = [];
  let sites: unknown[] = [];
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/computers': () => LIST,
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/network/sites': () => ({ sites, computers: [{ id: PRD, name: 'prd' }] }),
    'POST /api/network/sites': async (request) => {
      const doc = (await request.json()) as Record<string, unknown>;
      sent.push(doc);
      const made = { ...site, ...doc, id: 3, revision: 1 };
      sites = [made];
      return Response.json({ site: made }, { status: 201 });
    },
  });
  const { user } = open('/computers/sites/new', { is_admin: true });
  const name = await screen.findByRole('textbox', { name: 'Naziv' });
  expect(screen.queryByRole('tab')).toBeNull();
  await user.type(name, 'Ured{Enter}');
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({ name: 'Ured', machines: [], segments: [] });
  expect(await screen.findByRole('tab', { name: 'Mreža' })).toBeTruthy();
});

test('a segment is picked, not typed, and what the server refuses is said in its dialog', async () => {
  const sent: unknown[] = [];
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/computers': () => LIST,
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/network/sites': () => ({ sites: [site], computers: [{ id: PRD, name: 'prd' }] }),
    'PUT /api/network/sites/3': async (request) => {
      sent.push(await request.json());
      return Response.json({ error: 'site_machine_trunk', detail: 'prd' }, { status: 400 });
    },
  });
  const { user } = open('/computers/sites/3', { is_admin: true });
  await user.click(await screen.findByRole('button', { name: 'Dodaj segment' }));
  const dialog = await screen.findByRole('dialog');
  const add = within(dialog).getByRole('button', { name: 'Dodaj' });
  await user.type(within(dialog).getByLabelText('Naziv'), 'iot');
  // An address is the subnet's: until there is one, only its host part could be written.
  expect(within(dialog).getByLabelText('Pristupnik')).toHaveProperty('disabled', true);
  await user.type(within(dialog).getByLabelText('Podmreža'), '10.0.0.0/2');
  expect(add).toHaveProperty('disabled', true);
  await user.type(within(dialog).getByLabelText('Podmreža'), '4');
  // A subnet given, the usual addresses are filled in and only the host part is written.
  expect(within(dialog).getByLabelText('Pristupnik')).toHaveProperty('value', '1');
  const own = within(dialog).getByLabelText('Vlastita adresa: prd');
  expect(own).toHaveProperty('value', '252');
  await user.clear(own);
  await user.type(own, '256');
  expect(add).toHaveProperty('disabled', true);
  await user.clear(own);
  await user.type(own, '2');
  await user.click(within(dialog).getByLabelText('DHCP'));
  const from = within(dialog).getByLabelText('Raspon od');
  expect(from).toHaveProperty('value', '100');
  await user.clear(from);
  await user.type(from, '10');
  const to = within(dialog).getByLabelText('Raspon do');
  await user.clear(to);
  await user.type(to, '20');
  expect(within(dialog).getByLabelText('Trajanje zakupa')).toHaveProperty('value', '43200');
  // Servers are chosen as chips, from those offered or written out whole when they are one.
  const dns = within(dialog).getByLabelText('DNS poslužitelji');
  fireEvent.change(dns, { target: { value: '1.1.1.1' } });
  await user.type(dns, '9.9.9.9');
  expect(within(dialog).queryByRole('button', { name: 'Ukloni 9.9.9.9' })).toBeNull();
  await user.type(dns, 'x{Enter}');
  expect(dns.getAttribute('aria-invalid')).toBe('true');
  await user.clear(dns);
  await user.type(dns, '9.9.9.9{Enter}');
  await user.click(within(dialog).getByRole('button', { name: 'Ukloni 9.9.9.9' }));
  await user.type(within(dialog).getByLabelText('NTP poslužitelji'), 'pool.ntp.org{Enter}');
  await user.click(add);
  expect(await within(dialog).findByText('Računalu treba trunk priključak. (prd)')).toBeTruthy();
  expect(screen.getByRole('dialog')).toBe(dialog);
  expect(sent[0]).toMatchObject({
    name: 'Kuća',
    segments: [
      { name: 'lan' },
      {
        name: 'iot',
        addresses: { [PRD]: '10.0.0.2' },
        trust: 'internet',
        gateway: '10.0.0.1',
        dhcp: {
          from: '10.0.0.10',
          to: '10.0.0.20',
          lease_time: 43200,
          dns: ['1.1.1.1'],
          ntp: ['pool.ntp.org'],
        },
      },
    ],
  });
});

test('a site another router runs offers no WAN port and no token address', async () => {
  const sent: Record<string, unknown>[] = [];
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/computers': () => LIST,
    'GET /api/containers/all': () => ({ hosts: [] }),
    [`GET /api/computers/${PRD}/agent/v1/network`]: () => ({ ports: [] }),
    ...kept(site, sent),
  });
  const { user } = open('/computers/sites/3', { is_admin: true });
  const uses = async (add: string) => {
    await user.click(screen.getByRole('button', { name: add }));
    const choice = within(await screen.findByRole('dialog')).getByLabelText('Uloga');
    const offered = within(choice)
      .getAllByRole('option')
      .map((each) => each.textContent);
    await user.keyboard('{Escape}');
    return offered;
  };
  await user.click(await screen.findByRole('tab', { name: 'Pričuva' }));
  const elsewhere = screen.getByLabelText('Mrežu vodi drugi usmjernik');
  expect(await uses('Dodaj priključak')).toContain('WAN');
  expect(await uses('Dodaj plutajuću adresu')).toContain('Žeton');
  await user.click(elsewhere);
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({ routed_elsewhere: true });
  expect(await uses('Dodaj priključak')).not.toContain('WAN');
  expect(await uses('Dodaj plutajuću adresu')).toEqual(['Ulaz', 'Aplikacija']);
  const takeover = screen.getByRole('button', { name: 'Preuzmite usmjeravanje' });
  expect(takeover.previousElementSibling?.textContent).toContain('ostavite ga uključenim');
  expect(sent).toHaveLength(1);
  await user.click(takeover);
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]).toMatchObject({ routed_elsewhere: false });
});

test('devices are found by a part of their name, address or MAC and by segment', async () => {
  const camera = {
    name: 'kamera',
    mac: 'cc:00:00:00:00:02',
    segment: 'cameras',
    address: '192.168.20.5',
    everywhere: false,
  };
  const cameras = { ...site.segments[0], name: 'cameras', vlan: 20, subnet: '192.168.20.0/24' };
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/computers': () => LIST,
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/network/sites': () => ({
      sites: [
        { ...site, segments: [...site.segments, cameras], devices: [...site.devices, camera] },
      ],
      computers: [{ id: PRD, name: 'prd' }],
    }),
    'GET /api/network/sites/3/map': () => ({
      view: 'logical',
      nodes: [],
      edges: [],
      connectors: [],
      outdated: [],
    }),
  });
  const { user } = open('/computers/sites/3', { is_admin: true });
  await user.click(await screen.findByRole('tab', { name: 'Uređaji 2' }));
  const devices = screen.getByRole('region', { name: 'Uređaji' });
  const shown = () =>
    within(devices)
      .queryAllByLabelText(/^Naziv: /)
      .map((each) => (each as HTMLInputElement).value);
  expect(shown()).toEqual(['nvr', 'kamera']);
  await user.type(within(devices).getByLabelText('Pretraži uređaje'), '20.5');
  expect(shown()).toEqual(['kamera']);
  await user.clear(within(devices).getByLabelText('Pretraži uređaje'));
  await user.selectOptions(within(devices).getByLabelText('Segment'), 'lan');
  expect(shown()).toEqual(['nvr']);
});

test('a device on the network the site does not know becomes one of its devices', async () => {
  const sent: Record<string, unknown>[] = [];
  const later = new Date(Date.now() + 3_600_000).toISOString();
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/computers': () => LIST,
    'GET /api/containers/all': () => ({ hosts: [] }),
    ...kept(site, sent),
    // The map tells the strangers: leases the site does not know, live, and seen where its
    // equipment is read; once one is made a device, it is one no longer.
    'GET /api/network/sites/3/map': () => ({
      view: 'logical',
      edges: [],
      connectors: [],
      outdated: [],
      nodes: sent.length
        ? []
        : [
            {
              id: 'stranger:dd:00:00:00:00:01',
              kind: 'stranger',
              name: 'tv-living',
              state: 'ok',
              mac: 'dd:00:00:00:00:01',
              segment: 'lan',
              addresses: ['192.168.1.150'],
              seen: later,
            },
          ],
    }),
  });
  const { user } = open('/computers/sites/3', { is_admin: true });
  await user.click(await screen.findByRole('tab', { name: /^Uređaji/ }));
  const online = await screen.findByRole('list', { name: 'Na mreži' });
  expect(
    within(online)
      .getAllByRole('button')
      .map((each) => each.firstElementChild?.textContent),
  ).toEqual(['tv-living']);
  await user.click(within(online).getByRole('button', { name: /tv-living/ }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByLabelText('Naziv')).toHaveProperty('value', 'tv-living');
  // A fixed address is one of the segment's free ones: not its gateway's, a machine's or a device's.
  const fixed = within(dialog).getByLabelText('Stalna adresa');
  const offered = within(fixed)
    .getAllByRole('option')
    .map((each) => (each as HTMLOptionElement).value);
  expect(offered[0]).toBe('');
  expect(offered).toContain('192.168.1.150');
  expect(offered).not.toContain('192.168.1.1');
  expect(offered).not.toContain('192.168.1.20');
  expect(offered).not.toContain('192.168.1.252');
  expect(offered).toHaveLength(254 - 3 + 1);
  await user.selectOptions(fixed, '192.168.1.30');
  await user.click(within(dialog).getByRole('button', { name: 'Dodaj' }));
  await waitFor(() => expect(screen.queryByRole('list', { name: 'Na mreži' })).toBeNull());
  expect(sent[0]).toMatchObject({
    devices: [{ name: 'nvr' }, { name: 'tv-living', address: '192.168.1.30' }],
  });
  expect(screen.getByRole('tab', { name: 'Uređaji 2' })).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('a machine whose Ponistra OS is older than its neighbours says so on Devices', async () => {
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/computers': () => LIST,
    'GET /api/containers/all': () => ({ hosts: [] }),
    ...kept(site, []),
    'GET /api/network/sites/3/map': () => ({
      view: 'logical',
      nodes: [{ id: `machine:${PRD}`, kind: 'machine', name: 'prd', state: 'ok' }],
      edges: [],
      connectors: [],
      outdated: [PRD],
    }),
  });
  const { user } = open('/computers/sites/3', { is_admin: true });
  await user.click(await screen.findByRole('tab', { name: /^Uređaji/ }));
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Ažurirajte Ponistra OS da biste vidjeli sve uređaje na mreži: prd',
  );
  expect(screen.queryByRole('list', { name: 'Na mreži' })).toBeNull();
});

test('a fixed address held twice is marked, and another segment offers its own free ones', async () => {
  const sent: Record<string, unknown>[] = [];
  const cameras = { ...site.segments[0], name: 'cameras', vlan: 20, subnet: '192.168.20.0/24' };
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/computers': () => LIST,
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/network/sites/3/map': () => ({
      view: 'logical',
      nodes: [],
      edges: [],
      connectors: [],
      outdated: [],
    }),
    ...kept(
      {
        ...site,
        segments: [site.segments[0], { ...cameras, gateway: '192.168.20.1', addresses: {} }],
        devices: [{ ...site.devices[0], address: '192.168.1.252' }],
      },
      sent,
    ),
  });
  const { user } = open('/computers/sites/3', { is_admin: true });
  await user.click(await screen.findByRole('tab', { name: /^Uređaji/ }));
  const address = screen.getByLabelText('Stalna adresa: nvr');
  expect(address.getAttribute('aria-invalid')).toBe('true');
  expect(screen.getByRole('alert').textContent).toContain('192.168.1.252');
  await user.selectOptions(address, '192.168.1.21');
  await waitFor(() => expect(sent).toHaveLength(1));
  await waitFor(() => expect(address.getAttribute('aria-invalid')).toBeNull());
  // Moved to a segment whose subnet does not hold it, the device leaves its address behind.
  await user.selectOptions(screen.getByLabelText('Segment: nvr'), 'cameras');
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]).toMatchObject({ devices: [{ segment: 'cameras', address: '' }] });
  const offered = within(screen.getByLabelText('Stalna adresa: nvr'))
    .getAllByRole('option')
    .map((each) => (each as HTMLOptionElement).value);
  expect(offered).toContain('192.168.20.2');
  expect(offered).not.toContain('192.168.20.1');
});

const MAP = {
  nodes: [
    { id: 'internet', kind: 'internet', name: '', state: 'ok' },
    {
      id: 'upstream:192.168.100.1',
      kind: 'upstream',
      name: '',
      state: 'ok',
      addresses: ['192.168.100.1'],
    },
    {
      id: `machine:${PRD}`,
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
      id: 'segment:lan',
      kind: 'segment',
      name: 'lan',
      state: 'ok',
      vlan: 0,
      subnet: '192.168.1.0/24',
      addresses: ['192.168.1.1'],
    },
    {
      id: 'stranger:dd:00:00:00:00:01',
      kind: 'stranger',
      name: 'tv-living',
      state: 'ok',
      mac: 'dd:00:00:00:00:01',
      segment: 'lan',
      network: 'lan',
      addresses: ['192.168.1.150'],
      via: { name: 'U6 LR North', ssid: 'Mlaka', signal: -51 },
    },
    {
      id: 'unifi:cc:00:00:00:00:01',
      kind: 'switch',
      name: 'USW Lite 8 PoE Down',
      model: 'USW Lite 8 PoE',
      state: 'ok',
      mac: 'cc:00:00:00:00:01',
      known: true,
      addresses: ['192.168.1.3'],
      via: { name: 'USW Flex 2.5G 8 PoE', port: 5 },
    },
    {
      id: 'device:cc:00:00:00:00:05',
      kind: 'device',
      name: 'tv',
      state: 'ok',
      mac: 'cc:00:00:00:00:05',
      network: 'lan',
      via: { name: 'USW Lite 8 PoE Down', port: 2 },
    },
  ],
  edges: [
    { id: 'a', source: 'internet', target: 'upstream:192.168.100.1' },
    { id: 'b', source: 'upstream:192.168.100.1', target: `machine:${PRD}` },
    { id: 'c', source: `machine:${PRD}`, target: 'segment:lan' },
    { id: 'e', source: 'segment:lan', target: 'stranger:dd:00:00:00:00:01' },
    { id: 'f', source: 'segment:lan', target: 'unifi:cc:00:00:00:00:01' },
    { id: 'g', source: 'unifi:cc:00:00:00:00:01', target: 'device:cc:00:00:00:00:05' },
  ],
  connectors: [],
  outdated: [],
};

test('the map lays the site out from the internet to its devices, a stranger becoming a device', async () => {
  const views: (string | null)[] = [];
  const joined = {
    ...site,
    connectors: [
      {
        id: 1,
        vendor: 'unifi',
        address: 'https://192.168.1.110:11443',
        hint: 'WXYZ',
        version: '10.6.109',
        error: '',
        lost: false,
        can: [],
      },
    ],
  };
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/computers': () => LIST,
    'GET /api/containers/all': () => ({ hosts: [] }),
    ...kept(joined, []),
    'GET /api/network/sites/3/map': (request) => {
      views.push(new URL(request.url).searchParams.get('view'));
      return MAP;
    },
  });
  // jsdom lays nothing out and applies no style sheet, which React Flow says of its pane.
  const told = vi.mocked(console.warn).getMockImplementation();
  vi.mocked(console.warn).mockImplementation((...args: unknown[]) => {
    if (!/^\[React Flow\]: (The parent container|It seems that you haven't)/.test(String(args[0])))
      told?.(...args);
  });
  // React Flow measures a node that appears or changes size through it, which jsdom leaves out.
  vi.stubGlobal(
    'DOMMatrixReadOnly',
    class {
      m22 = 1;
    },
  );
  const { laidOut } = await import('./siteLayout');
  // Holders are closed until opened, which places what stands on them inside their frames.
  expect(laidOut(MAP as never).nodes.some((each) => each.parentId)).toBe(false);
  const laid = laidOut(MAP as never, new Set(['segment:lan', 'unifi:cc:00:00:00:00:01'])).nodes;
  const placed = Object.fromEntries(laid.map((each) => [each.id, each.position.x]));
  expect(placed.internet).toBeLessThan(placed[`machine:${PRD}`]);
  expect(placed[`machine:${PRD}`]).toBeLessThan(placed['segment:lan']);
  // What stands on a segment is placed inside its frame.
  expect(laid.find((each) => each.id === 'stranger:dd:00:00:00:00:01')?.parentId).toBe(
    'segment:lan',
  );
  // One segment chosen leaves out the others and what stands in them, the switches staying.
  const only = laidOut(MAP as never, new Set(), 'cameras').nodes.map((each) => each.id);
  expect(only).toContain('unifi:cc:00:00:00:00:01');
  expect(only).not.toContain('segment:lan');
  expect(only).not.toContain('stranger:dd:00:00:00:00:01');
  // What hangs on a switch is placed inside the switch's frame and tells its segment.
  expect(laid.find((each) => each.id === 'device:cc:00:00:00:00:05')?.parentId).toBe(
    'unifi:cc:00:00:00:00:01',
  );

  const { user } = open('/computers/sites/3', { is_admin: true });
  const tabs = await screen.findAllByRole('tab');
  expect(tabs.at(-1)?.textContent).toBe('Karta');
  await user.click(screen.getByRole('tab', { name: 'Karta' }));
  expect(await screen.findByText('Izlaz operatera')).toBeTruthy();
  expect(screen.getByText('Usmjernik · Aktivan')).toBeTruthy();
  expect(screen.getByText('Switch · USW Lite 8 PoE')).toBeTruthy();
  // A switch is closed, telling how many hang on it; a press opens it with all their details.
  expect(screen.queryByText('Uređaj · lan')).toBeNull();
  expect(screen.queryByText('USW Flex 2.5G 8 PoE · port 5')).toBeNull();
  const switched = screen
    .getByText('USW Lite 8 PoE Down')
    .closest('.react-flow__node') as HTMLElement;
  expect(within(switched).getByText('Uređaji: 1')).toBeTruthy();
  // A press would start d3's pan, which needs the event's window that jsdom leaves out.
  fireEvent.click(screen.getByText('USW Lite 8 PoE Down'));
  expect(await screen.findByText('USW Flex 2.5G 8 PoE · port 5')).toBeTruthy();
  expect(screen.getByText('Uređaj · lan')).toBeTruthy();
  expect(screen.getByText('USW Lite 8 PoE Down · port 2')).toBeTruthy();
  fireEvent.click(screen.getAllByText('lan').find((each) => each.closest('.react-flow__node'))!);
  expect(await screen.findByText('U6 LR North · Mlaka · −51 dBm')).toBeTruthy();
  fireEvent.click(screen.getByText('USW Lite 8 PoE Down'));
  await waitFor(() => expect(screen.queryByText('Uređaj · lan')).toBeNull());
  // A long press or right click opens a card's menu.
  fireEvent.contextMenu(screen.getByText('tv-living'));
  // React Flow keeps its nodes hidden until it has measured them, which jsdom never does.
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Dodaj uređaj', hidden: true }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByLabelText('MAC adresa')).toHaveProperty('value', 'dd:00:00:00:00:01');
  await user.click(within(dialog).getByRole('button', { name: 'Dodaj' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByRole('tab', { name: 'Uređaji 2' })).toBeTruthy();
  // A switch that is also one of the site's devices opens as that device.
  fireEvent.contextMenu(screen.getByText('USW Lite 8 PoE Down'));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Uredi', hidden: true }));
  const held = await screen.findByRole('dialog');
  expect(within(held).getByLabelText('Naziv')).toHaveProperty('value', 'nvr');
  await user.click(within(held).getByRole('button', { name: 'Odustani' }));
  // With equipment read, the wiring is drawn first and the segments on asking.
  expect(views[0]).toBe('physical');
  await user.selectOptions(screen.getByLabelText('Prikaz'), 'logical');
  await waitFor(() => expect(views.at(-1)).toBe('logical'));
});

test('a managed switch is renamed, restarted and its ports acted on from its card', async () => {
  const sent: unknown[] = [];
  const port = {
    up: true,
    speed: 1000,
    poe: null,
    errors: 0,
    enabled: true,
    power: null,
    vlan: null,
    carries: false,
  };
  const managed = {
    ...MAP,
    nodes: MAP.nodes.map((each) =>
      each.kind === 'switch'
        ? {
            ...each,
            known: false,
            connector: 1,
            can: ['cycle', 'enabled', 'power', 'restart', 'vlan'],
            ports: [
              { ...port, idx: 1, name: 'Port 1' },
              { ...port, idx: 2, name: 'Camera', poe: 4.2, power: true, vlan: 0 },
              { ...port, idx: 9, name: 'Port 9', speed: 2500, carries: true },
            ],
          }
        : each,
    ),
  };
  let refusing = false;
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/computers': () => LIST,
    'GET /api/containers/all': () => ({ hosts: [] }),
    ...kept(site, []),
    'GET /api/network/sites/3/map': () => managed,
    'POST /api/network/sites/3/connectors/1/act': async (request) => {
      sent.push(await request.json());
      return refusing
        ? Response.json({ error: 'equipment_refused' }, { status: 422 })
        : new Response(null, { status: 204 });
    },
  });
  const told = vi.mocked(console.warn).getMockImplementation();
  vi.mocked(console.warn).mockImplementation((...args: unknown[]) => {
    if (!/^\[React Flow\]: (The parent container|It seems that you haven't)/.test(String(args[0])))
      told?.(...args);
  });
  vi.stubGlobal(
    'DOMMatrixReadOnly',
    class {
      m22 = 1;
    },
  );
  const { user } = open('/computers/sites/3', { is_admin: true });
  await user.click(await screen.findByRole('tab', { name: 'Karta' }));
  const menu = async (name: string) => {
    fireEvent.contextMenu(await screen.findByText('USW Lite 8 PoE Down'));
    return screen.findByRole('menuitem', { name, hidden: true });
  };
  // What the system cannot do is there, disabled.
  expect((await menu('Preimenuj')).getAttribute('aria-disabled')).toBe('true');
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  fireEvent.click(await menu('Ponovno pokreni'));
  const confirm = await screen.findByRole('alertdialog');
  await user.click(within(confirm).getByRole('button', { name: 'Ponovno pokreni' }));
  await waitFor(() => expect(sent).toEqual([{ action: 'restart', mac: 'cc:00:00:00:00:01' }]));

  fireEvent.click(await menu('Portovi'));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText('1.000 Mb/s · 4,2 W · lan')).toBeTruthy();
  // A port's menu: one that powers nothing has no power to cycle, one carrying equipment is
  // not cut.
  fireEvent.contextMenu(within(dialog).getByText('Port 9'));
  const cut = await screen.findByRole('menuitem', { name: 'Isključi port', hidden: true });
  expect(cut.getAttribute('aria-disabled')).toBe('true');
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  fireEvent.contextMenu(within(dialog).getByText('Camera'));
  fireEvent.click(
    await screen.findByRole('menuitem', { name: 'Ponovno uključi napajanje', hidden: true }),
  );
  await waitFor(() =>
    expect(sent.at(-1)).toEqual({ action: 'cycle', mac: 'cc:00:00:00:00:01', port: 2 }),
  );
  refusing = true;
  fireEvent.contextMenu(within(dialog).getByText('Camera'));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Isključi port', hidden: true }));
  expect(await within(dialog).findByRole('alert')).toHaveProperty(
    'textContent',
    'Sustav za upravljanje odbio je radnju.',
  );
  expect(sent.at(-1)).toEqual({
    action: 'enabled',
    mac: 'cc:00:00:00:00:01',
    port: 2,
    on: false,
  });
});

test('a UniFi controller is added to the site with its key, and a refusal says why', async () => {
  const sent: unknown[] = [];
  let refusing = true;
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/computers': () => LIST,
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/network/sites': () => ({ sites: [site], computers: [{ id: PRD, name: 'prd' }] }),
    'POST /api/network/sites/3/connectors': async (request) => {
      sent.push(await request.json());
      if (refusing)
        return new Response(JSON.stringify({ error: 'connector_secret' }), { status: 422 });
      return { connector: { id: 1 } };
    },
  });
  const { user } = open('/computers/sites/3', { is_admin: true });
  await user.click(await screen.findByRole('button', { name: 'Dodaj sustav' }));
  const dialog = await screen.findByRole('dialog');
  const save = within(dialog).getByRole('button', { name: 'Spremi' });
  expect(save).toHaveProperty('disabled', true);
  await user.type(within(dialog).getByLabelText('Adresa'), '192.168.1.110:11443');
  await user.type(within(dialog).getByLabelText('API ključ'), 'key');
  await user.click(save);
  expect(await within(dialog).findByRole('alert')).toHaveProperty(
    'textContent',
    'Sustav odbija ključ.',
  );
  refusing = false;
  await user.click(save);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(sent.at(-1)).toEqual({
    vendor: 'unifi',
    address: '192.168.1.110:11443',
    secret: 'key',
    site: '',
  });
});

test('a connected system is saved only once its address, key or site changes', async () => {
  const joined = {
    ...site,
    connectors: [
      {
        id: 1,
        vendor: 'unifi',
        address: 'https://192.168.1.110:11443',
        hint: 'WXYZ',
        version: '10.6.109',
        error: '',
        lost: false,
        can: [],
      },
    ],
  };
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/computers': () => LIST,
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/network/sites': () => ({ sites: [joined], computers: [{ id: PRD, name: 'prd' }] }),
  });
  const { user } = open('/computers/sites/3', { is_admin: true });
  await user.click(await screen.findByRole('button', { name: /192\.168\.1\.110:11443/ }));
  const dialog = await screen.findByRole('dialog');
  const save = within(dialog).getByRole('button', { name: 'Spremi' });
  expect(save).toHaveProperty('disabled', true);
  await user.type(within(dialog).getByLabelText('Adresa'), '/');
  expect(save).toHaveProperty('disabled', true);
  await user.type(within(dialog).getByLabelText('API ključ'), 'key');
  expect(save).toHaveProperty('disabled', false);
});

test('the main line runs straight from the gateway through the active router along the switches', async () => {
  const { laidOut } = await import('./siteLayout');
  const router = (id: string, role: string) =>
    ({ id, kind: 'machine', name: id, state: 'ok', router: true, role }) as const;
  const gear = (id: string, kind: 'switch' | 'ap') =>
    ({ id, kind, name: id, state: 'ok' }) as const;
  const laid = laidOut({
    view: 'physical',
    nodes: [
      { id: 'internet', kind: 'internet', name: '', state: 'ok' },
      { id: 'upstream', kind: 'upstream', name: '', state: 'ok' },
      router('dev', 'standby'),
      router('prd', 'active'),
      gear('switch1', 'switch'),
      gear('up', 'ap'),
      gear('switch2', 'switch'),
      gear('down', 'ap'),
      gear('switch3', 'switch'),
      gear('north', 'ap'),
    ],
    edges: [
      { id: 'a', source: 'internet', target: 'upstream' },
      { id: 'b', source: 'upstream', target: 'dev' },
      { id: 'c', source: 'upstream', target: 'prd' },
      { id: 'd', source: 'dev', target: 'switch1' },
      { id: 'e', source: 'prd', target: 'switch1' },
      { id: 'f', source: 'switch1', target: 'up' },
      { id: 'g', source: 'switch1', target: 'switch2' },
      { id: 'h', source: 'switch1', target: 'down' },
      { id: 'i', source: 'switch2', target: 'switch3' },
      { id: 'j', source: 'switch3', target: 'north' },
    ],
    connectors: [],
    outdated: [],
  });
  const at = Object.fromEntries(laid.nodes.map((each) => [each.id, each.position]));
  // The standby above the active one in its column, its lines kept; leaf access points held.
  expect(at.dev.x).toBe(at.prd.x);
  expect(at.dev.y).toBeLessThan(at.prd.y);
  expect(at.switch1.x).toBeLessThan(at.switch2.x);
  expect(at.up).toBeUndefined();
  expect(Math.min(...laid.nodes.map((each) => each.position.y))).toBe(0);
  expect(laid.edges.map((each) => each.id)).toContain('d');
});

test('a tree is laid out with its deepest line level and the other children around it', async () => {
  const { tree } = await import('./siteLayout');
  const card = (id: string, height = 40) => ({ id, width: 200, height });
  const boxes = tree(
    [
      card('upstream'),
      card('prd', 56),
      card('switch1', 56),
      card('up', 80),
      card('switch2'),
      card('down', 80),
      card('switch3'),
      card('north'),
      card('offline', 56),
    ],
    [
      ['upstream', 'prd'],
      ['prd', 'switch1'],
      ['switch1', 'up'],
      ['switch1', 'switch2'],
      ['switch1', 'down'],
      ['switch2', 'switch3'],
      ['switch3', 'north'],
    ],
  );
  const at = (id: string) => boxes.get(id)!;
  // One level line through the centres, a column further at each step.
  const line = ['upstream', 'prd', 'switch1', 'switch2', 'switch3', 'north'];
  expect(new Set(line.map((id) => at(id).y)).size).toBe(1);
  line.slice(1).forEach((id, step) => expect(at(id).x).toBeGreaterThan(at(line[step]).x));
  // A switch's other children one above the line and one below, as far from it.
  expect(at('up').x).toBe(at('switch2').x);
  expect(at('switch2').y - at('up').y).toBe(at('down').y - at('switch2').y);
  expect(at('up').y + at('up').height / 2).toBeLessThan(at('switch2').y - at('switch2').height / 2);
  // What nothing leads to stands below as a tree of its own.
  expect(at('offline').y - at('offline').height / 2).toBeGreaterThan(
    at('down').y + at('down').height / 2,
  );
});

test('a publication is found by search and deleted from its own row', async () => {
  const sent: Record<string, unknown>[] = [];
  const more = { ...site.services[0], name: 'files.example.org', reach: 'both' };
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/computers': () => LIST,
    'GET /api/containers/all': () => ({ hosts: [] }),
    ...kept({ ...site, services: [...site.services, more] }, sent),
  });
  const { user } = open('/computers/sites/3', { is_admin: true });
  await user.click(await screen.findByRole('tab', { name: /^Objava/ }));
  const list = screen.getByRole('table', { name: 'Objave' });
  const names = () =>
    within(list)
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.querySelector('td')?.textContent);
  expect(names()).toEqual(['nvr.example.org', 'files.example.org']);
  expect(within(list).getByText('U kući i izvana')).toBeTruthy();
  await user.type(screen.getByLabelText('Pretraži objave'), 'files');
  expect(names()).toEqual(['files.example.org']);
  await user.click(within(list).getByRole('button', { name: 'Ukloni' }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({ services: [{ name: 'nvr.example.org' }] });
});

test('a target shows its address with the guest named there, whose device is not renamed by hand', async () => {
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/computers': () => LIST,
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/network/sites/3/map': () => ({
      view: 'logical',
      nodes: [],
      edges: [],
      connectors: [],
      outdated: [],
    }),
    ...kept(
      {
        ...site,
        devices: [{ ...site.devices[0], name: 'baba', title: 'BABA', guest: true }],
        services: [{ ...site.services[0], target: 'baba' }],
      },
      [],
    ),
  });
  const { user } = open('/computers/sites/3', { is_admin: true });
  await user.click(await screen.findByRole('tab', { name: /^Objava/ }));
  const row = within(screen.getByRole('table', { name: 'Objave' })).getAllByRole('row')[1];
  expect(within(row).getByText('192.168.1.20')).toBeTruthy();
  expect(within(row).getByText('baba')).toBeTruthy();
  await user.click(screen.getByRole('tab', { name: /^Uređaji/ }));
  expect((screen.getByLabelText('Naziv: baba') as HTMLInputElement).disabled).toBe(true);
});

test("Infra's left column opens the first site under its heading, and New site is in a site's menu", async () => {
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/computers': () => LIST,
    'GET /api/containers/all': () => ({ hosts: [] }),
    ...kept(site, []),
  });
  const { user } = open('/computers', { is_admin: true });
  const side = await screen.findByRole('region', { name: 'Mreže lokacija' });
  expect(within(side).queryByRole('link', { name: /Kuća/ })).toBeNull();
  await user.click(within(side).getByRole('link', { name: 'Mreže lokacija' }));
  expect(await screen.findByRole('heading', { name: 'Kuća' })).toBeTruthy();
  const row = await within(side).findByRole('link', { name: /Kuća/ });
  expect(row.textContent).toBe('Kućahome.arpa');
  expect(row.getAttribute('aria-current')).toBe('page');
  await user.pointer({ keys: '[MouseRight]', target: row });
  await user.click(await screen.findByRole('menuitem', { name: 'Nova lokacija' }));
  expect(await screen.findByRole('heading', { name: 'Nova lokacija' })).toBeTruthy();
});

test("a site's publishing tells when its domain and each certificate end", async () => {
  const day = 86_400_000;
  const at = (days: number) => new Date(Date.now() + days * day + 3_600_000).toISOString();
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/computers': () => LIST,
    'GET /api/containers/all': () => ({ hosts: [] }),
    ...kept(site, []),
    'GET /api/network/sites/3/expiry': () => ({
      domain: { name: 'example.org', expires: at(20), registrar: 'Registrar', error: '' },
      certificates: [
        {
          name: '*.example.org',
          expires: at(2),
          computers: [PRD],
          serves: ['nvr.example.org', 'mail.example.org'],
        },
      ],
      missing: [{ name: 'cam.example.org', computers: [PRD] }],
      unread: [],
      outdated: [PRD],
    }),
  });
  const { user } = open('/computers/sites/3', { is_admin: true });
  await user.click(await screen.findByRole('tab', { name: /^Objava/ }));
  const section = await screen.findByRole('region', { name: 'Istek' });
  const rows = await within(section).findAllByRole('row');
  expect(rows.map((row) => row.textContent)).toEqual([
    'Javno imeVrstaIstječePreostalo',
    'cam.example.orgCertifikatprdNema certifikata',
    expect.stringMatching(/^\*\.example\.orgDNS imena\s*\(2\)Certifikatprd.+2 d$/),
    expect.stringMatching(/^example\.orgRegistracija domeneRegistrar.+20 d$/),
  ]);
  await user.click(within(section).getByRole('button', { name: 'DNS imena (2)' }));
  const names = within(await screen.findByRole('dialog', { name: '*.example.org' }));
  expect(names.getAllByRole('listitem')).toHaveLength(2);
  await user.type(names.getByRole('searchbox'), 'NVR');
  expect(names.getByRole('listitem').textContent).toBe('nvr.example.org');
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(within(section).getByRole('alert').textContent).toBe(
    'Ažurirajte Ponistra OS da biste vidjeli certifikat svakog imena: prd',
  );
});

test("a site's internet shows the traffic now and the last test, and tests again", async () => {
  let internet: object = { rate: null, outdated: [PRD] };
  let speed: object | null = null;
  let daily = false;
  const ports = [...site.ports, { computer: PRD, mac: 'aa:00:00:00:00:02', role: 'wan' }];
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/computers': () => LIST,
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/network/sites': () => ({
      sites: [
        {
          ...site,
          ports,
          speed,
          daily,
          measurements: speed
            ? {
                down: 62_000_000,
                up: 4_200_000,
                history: [{ at: '2026-12-09T08:00:00Z', down: 62_000_000, up: 3_100_000 }, speed],
              }
            : null,
        },
      ],
      computers: [{ id: PRD, name: 'prd' }],
    }),
    'GET /api/network/sites/3/internet': () => internet,
    'PATCH /api/network/sites/3/internet': async (request: Request) => {
      daily = (await request.json()).daily;
      return {};
    },
    'POST /api/network/sites/3/internet': () => {
      speed = {
        computer: PRD,
        at: '2026-12-10T08:00:00Z',
        down: 31_000_000,
        up: 4_200_000,
        latency: 12.5,
        servers: ['first', 'second'],
        error: '',
      };
      return { speed };
    },
  });
  const { user } = open('/computers/sites/3', { is_admin: true });
  const section = await screen.findByRole('region', { name: 'Internet' });
  expect(
    await within(section).findByText(
      'Ažurirajte Ponistra OS da biste vidjeli brzinu interneta: prd',
    ),
  ).toBeTruthy();
  internet = {
    rate: {
      parallel: true,
      computer: PRD,
      down: 2_500_000,
      up: 400_000,
      at: '2026-12-10T08:00:00Z',
    },
    outdated: [],
  };
  expect(await within(section).findByText('Sada 2,50 MB/s', {}, { timeout: 4000 })).toBeTruthy();
  expect(within(section).queryByRole('alert')).toBeNull();
  expect(within(section).getByText('Sada 0,40 MB/s')).toBeTruthy();
  await user.click(within(section).getByRole('button', { name: 'Testiraj' }));
  expect(
    await within(section).findByText(
      /^Preuzimanje 31,00 MB\/s · Slanje 4,20 MB\/s · Latencija 12,50 ms · /,
    ),
  ).toBeTruthy();
  expect(within(section).getByText('62,00 MB/s', { selector: 'div' })).toBeTruthy();
  expect(within(section).getByText('Povijest testova')).toBeTruthy();
  expect(within(section).getAllByRole('meter')).toHaveLength(2);
  await user.click(within(section).getByRole('checkbox'));
  await waitFor(() => expect(daily).toBe(true));
});

const siteServed = (given: object, sent: Record<string, unknown>[]) => ({
  'GET /api/watches': () => ({ watches: [] }),
  'GET /api/computers': () => LIST,
  'GET /api/containers/all': () => ({ hosts: [] }),
  'GET /api/network/sites/3/map': () => ({
    view: 'logical',
    nodes: [],
    edges: [],
    connectors: [],
    outdated: [],
  }),
  ...kept(given, sent),
});

test("a server's port alert opens its site's trunk moved to that port", async () => {
  const sent: Record<string, unknown>[] = [];
  serve({
    ...siteServed(site, sent),
    [`GET /api/computers/${PRD}/agent/v1/network`]: () => ({
      config: {},
      links: [
        { name: 'eno1', kind: 'port', mac: 'aa:00:00:00:00:01', carrier: true, addresses: [] },
        { name: 'eno2', kind: 'port', mac: 'bb:00:00:00:00:02', carrier: true, addresses: [] },
      ],
    }),
  });
  const { user } = open(`/computers/sites?computer=${PRD}&port=bb:00:00:00:00:02`, {
    is_admin: true,
  });
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByLabelText<HTMLInputElement>('MAC adresa').value).toBe(
    'bb:00:00:00:00:02',
  );
  await user.click(within(dialog).getByRole('button', { name: 'Spremi' }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({
    ports: [{ computer: PRD, mac: 'bb:00:00:00:00:02', role: 'trunk' }],
  });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByRole('tab', { name: /^Pričuva/ }).getAttribute('aria-selected')).toBe('true');
});

test("a guest's reservation, made from the address written into it, is not changed here", async () => {
  serve(
    siteServed(
      {
        ...site,
        devices: [
          { ...site.devices[0], name: 'dida', title: 'DIDA', guest: true, from_guest: true },
        ],
        services: [{ ...site.services[0], target: 'dida' }],
      },
      [],
    ),
  );
  const { user } = open('/computers/sites/3', { is_admin: true });
  await user.click(await screen.findByRole('tab', { name: /^Uređaji/ }));
  for (const label of ['MAC adresa: dida', 'Stalna adresa: dida', 'Segment: dida'])
    expect((screen.getByLabelText(label) as HTMLInputElement).disabled).toBe(true);
  const row = screen.getByLabelText('MAC adresa: dida').closest('tr')!;
  expect(within(row).getByRole('button', { name: 'Ukloni' })).toHaveProperty('disabled', true);
});
