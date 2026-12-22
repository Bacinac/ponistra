// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { downloads, open, rowMenuItem, serve as served } from '../testing';

/** A machine's page asks its agent what is wrong on every page but the overview. */
const serve = (handlers: Parameters<typeof served>[0]) =>
  served({ 'GET /api/computers/:id/agent/v1/alerts': () => [], ...handlers });

const ID = '7d4b0f9e-58a3-4d7b-9a8e-3b1f0c2d9e10';
const OLD = '2c1e8f4a-0b9d-4e7c-8a6f-5d3b2a1c0e9f';
const ivo = { id: 1, name: 'Ivo Bošković', email: 'ivo@example.com' };
const ana = { id: 2, name: 'Ana Horvat', email: 'ana@example.com' };

const computer = {
  id: ID,
  name: 'recepcija',
  title: 'Recepcija',
  connected: false,
  connected_at: null,
  seen_at: '2026-11-26T14:00:00Z',
  agent: '0.2.31',
  facts: {},
  ignored: {},
  alerts: [
    {
      key: 'disk',
      severity: 'critical',
      text: 'Disk se puni',
      raised_at: '2026-11-26T13:00:00Z',
      cleared_at: null,
    },
  ],
  enrolled_at: '2026-11-20T10:00:00Z',
  left_at: null,
  recovery_key_at: '2026-11-20T10:01:00Z',
  recovery_key_disk: '0b7c4a5e-2f3d-4c1b-9a8e-6d5f4e3c2b1a',
  replaced_by: null,
  backup_password_at: null,
  taskbar: null,
  quiet: false,
  quiet_guests: [],
};

const office = [
  { id: 'ponistra', name: 'Ponistra', kind: 'ponistra-path', target: '/' },
  { id: 'files', name: 'Datoteke', kind: 'ponistra-path', target: '/files' },
];

const quiet = {
  causes: [],
  cpu: 12.5,
  memory: { used: 4e9, total: 10e9 },
  network: 2048,
  disk: { name: '/var', used: 30e9, size: 100e9, share: 30, full: false },
  guests: null,
  backup: null,
  copies: null,
  alone: '',
};

const desk = {
  ...computer,
  connected: true,
  alerts: [],
  ignored: {},
  facts: {
    machine: { os: { variant: 'desktop' } },
    image: { role: 'workstation', channel: 'stable', booted: { version: '0.3.4' } },
  },
};

test('a manager sees the computer, opens its recovery key and adds a manager', async () => {
  const added: unknown[] = [];
  serve({
    'GET /api/computers/:id/agent/v1/guests': () =>
      Response.json({ error: 'computer_offline' }, { status: 503 }),
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/computers': () => ({
      computers: [computer],
      orphaned: [],
      codes: [],
      can_add: false,
      order: [],
      taskbar: office,
    }),
    'GET /api/computers/:id': () => ({
      ...computer,
      managers: [ivo],
      persons: [],
      openings: [],
    }),
    'GET /api/computers/:id/agent/v1/machine': () =>
      Response.json({ error: 'computer_offline' }, { status: 503 }),
    'POST /api/computers/:id/secrets/recovery-key': () => ({
      value: '1111-2222-3333-4444-5555',
      at: computer.recovery_key_at,
    }),
    'GET /api/people': () => ({ users: [ivo, ana], groups: [] }),
    'POST /api/computers/:id/managers': async (request) => {
      added.push(await request.json());
    },
  });
  const { user } = open(`/computers/${ID}/system`);

  const side = await screen.findByRole('navigation', { name: 'Infra' });
  expect(within(side).getByRole('link', { name: /Recepcija/ })).toBeTruthy();
  expect(await screen.findByText(/Nije povezano · zadnji put/)).toBeTruthy();
  // The secrets are needed most while the machine does not answer.
  expect(await screen.findByText('Računalo ga još nije predalo.')).toBeTruthy();
  expect(screen.getByText(computer.recovery_key_disk)).toBeTruthy();

  await user.click(screen.getByRole('button', { name: 'Prikaži' }));
  expect(await screen.findByText('5555')).toBeTruthy();

  await user.click(await screen.findByRole('button', { name: 'Novi upravitelj' }));
  await user.selectOptions(await screen.findByLabelText('Novi upravitelj'), 'Ana Horvat');
  await user.click(screen.getByRole('button', { name: 'Dodaj' }));
  await waitFor(() => expect(added).toEqual([{ user: 2 }]));
  const managers = within(screen.getByRole('region', { name: 'Upravitelji' }));
  fireEvent.contextMenu(managers.getByText(/Ivo Bošković/));
  const last = await screen.findByRole('menuitem', { name: 'Ukloni upravitelja' });
  expect(last.getAttribute('aria-disabled')).toBe('true');
});

test("a waiting code and a computer without managers carry their actions in the row's menu", async () => {
  const calls: string[] = [];
  serve({
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/computers': () => ({
      computers: [],
      orphaned: [{ ...computer, id: OLD, title: 'Skladište' }],
      codes: [
        {
          id: 9,
          hint: '7Q4K',
          made_at: '2026-12-14T10:00:00Z',
          expires_at: '2026-12-15T10:00:00Z',
        },
      ],
      can_add: false,
      order: [],
      taskbar: office,
    }),
    'DELETE /api/computers/codes/:id': (_request, params) => {
      calls.push(`delete ${params.id}`);
      return new Response(null, { status: 204 });
    },
    'POST /api/computers/:id/take': (_request, params) => {
      calls.push(`take ${params.id}`);
      return new Response(null, { status: 204 });
    },
  });
  const { user } = open('/computers');

  const codes = within(await screen.findByRole('region', { name: 'Kodovi koji čekaju' }));
  expect(codes.queryByRole('button')).toBeNull();
  fireEvent.contextMenu(codes.getByText('…7Q4K'));
  await user.click(await screen.findByRole('menuitem', { name: 'Obriši kod' }));
  await waitFor(() => expect(calls).toEqual(['delete 9']));

  const orphaned = within(screen.getByRole('region', { name: 'Bez upravitelja' }));
  expect(orphaned.queryByRole('button')).toBeNull();
  fireEvent.contextMenu(orphaned.getByText('Skladište'));
  await user.click(await screen.findByRole('menuitem', { name: 'Preuzmi' }));
  await waitFor(() => expect(calls).toEqual(['delete 9', `take ${OLD}`]));
});

test('a direct inventory needs explicit SSH approval before remote preparation', async () => {
  const saved = downloads();
  const sent: unknown[] = [];
  const key = 'ssh-ed25519 AAAA';
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/network/sites': () => ({ sites: [], computers: [] }),
    'GET /api/computers': () => ({
      computers: [],
      orphaned: [],
      codes: [],
      can_add: true,
      order: [],
    }),
    'GET /api/containers/all': () => ({ hosts: [] }),
    'POST /api/computers/install/probe': () => ({
      id: 'sample',
      script: 'print(1)',
      expires_at: '2026-11-26T15:00:00Z',
    }),
    'POST /api/network/drafts': async (request) => {
      const observed = await request.json();
      expect(observed.hostname).toBe('office');
      expect(observed.ssh_key).toBeUndefined();
      expect(observed.disks).toBeUndefined();
      return { id: 42, model: { name: 'office' } };
    },
    'GET /api/computers/install/probe/:id': () => ({
      inventory: {
        version: 1,
        hostname: 'office',
        tpm: true,
        network: {
          address: '192.0.2.20/24',
          gateway: '192.0.2.1',
          mac: '02:00:00:00:00:01',
          dns: ['192.0.2.1'],
          dynamic: false,
        },
        disks: [{ model: 'SSD', serial: 'Ab-123', size: 512000000000 }],
        guests: ['100'],
        guest_details: [{ kind: 'lxc', id: '100', name: 'office-app', mounts: ['/mnt/data'] }],
        mounts: ['/mnt/data'],
        ssh_key: [key],
        serial_devices: [],
        datasets: ['rpool'],
        vlans: [50],
      },
    }),
    'POST /api/computers/install': async (request) => {
      sent.push(await request.json());
      return {
        id: 3,
        hint: 'WXYZ',
        made_at: '2026-11-26T15:00:00Z',
        expires_at: '2026-12-03T15:00:00Z',
        code: 'ABCD-EFGH-JKMN-WXYZ',
        conf: 'test',
      };
    },
    'GET /api/computers/sticks': () => ({
      version: '0.2.31',
      network: { url: 'https://example.com/n', size: 100, sha256: 'a'.repeat(64) },
      full: { url: 'https://example.com/f', size: 200, sha256: 'b'.repeat(64) },
    }),
    'POST /api/computers/install/remote': async (request) => {
      sent.push(await request.json());
      return { script: 'print(2)' };
    },
  });
  const { user } = open('/computers', { is_admin: true });
  await user.click(await screen.findByRole('button', { name: 'Dodaj računalo' }));
  const form = within(await screen.findByRole('dialog', { name: 'Dodaj računalo' }));
  await user.click(form.getByRole('button', { name: 'Preuzmite skriptu za izravni prijenos' }));
  expect(await form.findByText(/office-app/)).toBeTruthy();
  await user.click(form.getByRole('button', { name: 'Predloži postavke usmjernika' }));
  expect((await form.findByRole('link', { name: /Otvori nacrt/ })).getAttribute('href')).toBe(
    '/computers/sites/drafts?draft=42',
  );
  expect((form.getByLabelText('SSH ključevi administratora') as HTMLTextAreaElement).value).toBe(
    '',
  );
  await user.click(form.getByRole('button', { name: /Upotrijebite javne SSH/ }));
  await user.selectOptions(form.getByLabelText('Prostor za instalaciju'), 'all');
  await user.type(form.getByLabelText(/ZFS kvota/), '150');
  await user.type(form.getByLabelText('Lozinka računa admin'), 'admin lozinka');
  await user.type(form.getByLabelText('Ponovite lozinku'), 'admin lozinka');
  await user.click(form.getByRole('button', { name: 'Izradi datoteku' }));
  await user.click(await form.findByRole('button', { name: /pripremu udaljenog pokretanja/ }));
  await waitFor(() =>
    expect(saved.map((s) => s.name)).toEqual(['ponistra-inventory-send.py', 'ponistra-remote.py']),
  );
  expect(sent).toEqual([
    expect.objectContaining({
      ssh_key: [key],
      serial: 'Ab-123',
      data_gb: 150,
      erase: true,
      network: '192.0.2.20/24 gateway 192.0.2.1 dns 192.0.2.1 mac 02:00:00:00:00:01',
    }),
    { conf: 'test' },
  ]);
});

test('importing a server pins its wired port and disk and resets erase consent', async () => {
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/network/sites': () => ({ sites: [], computers: [] }),
    'GET /api/computers': () => ({
      computers: [],
      orphaned: [],
      codes: [],
      can_add: true,
      order: [],
    }),
    'GET /api/containers/all': () => ({ hosts: [] }),
  });
  const { user } = open('/computers', { is_admin: true });
  await user.click(await screen.findByRole('button', { name: 'Dodaj računalo' }));
  const dialog = await screen.findByRole('dialog', { name: 'Dodaj računalo' });
  const form = within(dialog);
  const policy = form.getByLabelText('Prostor za instalaciju');
  await user.selectOptions(policy, 'all');
  const info = {
    version: 1,
    hostname: 'office',
    tpm: false,
    network: {
      address: '192.0.2.20/24',
      gateway: '192.0.2.1',
      mac: '02:00:00:00:00:01',
      dns: ['192.0.2.1'],
      dynamic: false,
    },
    disks: [{ model: 'SSD', serial: 'Ab-123', size: 512000000000 }],
    guests: ['100'],
    datasets: ['rpool'],
    serial_devices: [],
    vlans: [50],
  };
  const input = dialog.querySelector<HTMLInputElement>('input[type=file]')!;
  await user.upload(
    input,
    new File([JSON.stringify(info)], 'host.json', { type: 'application/json' }),
  );
  expect(await form.findByDisplayValue('192.0.2.20/24')).toBeTruthy();
  expect(form.getByText(/02:00:00:00:00:01/)).toBeTruthy();
  expect((form.getByLabelText('Serijski broj diska') as HTMLSelectElement).value).toBe('Ab-123');
  expect((policy as HTMLSelectElement).value).toBe('empty');
  expect(form.getByRole('alert').textContent).toContain('TPM');
  await user.upload(
    input,
    new File([JSON.stringify({ ...info, disks: [...info.disks, ...info.disks] })], 'bad.json', {
      type: 'application/json',
    }),
  );
  expect(await form.findByText(/Popis nije valjan/)).toBeTruthy();
});

test('an administrator makes a stick: the answers, then the code and install.conf to save', async () => {
  const saved = downloads();
  const sent: unknown[] = [];
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/network/sites': () => ({ sites: [], computers: [] }),
    'GET /api/computers': () => ({
      computers: [],
      orphaned: [],
      codes: [],
      can_add: true,
      order: [],
    }),
    'GET /api/containers/all': () => ({ hosts: [] }),
    'POST /api/computers/install': async (request) => {
      sent.push(await request.json());
      return {
        id: 3,
        hint: 'WXYZ',
        made_at: '2026-11-26T15:00:00Z',
        expires_at: '2026-12-03T15:00:00Z',
        code: 'ABCD-EFGH-JKMN-WXYZ',
        conf: '# Ponistra OS installation\nlanguage = hr\n',
      };
    },
    'GET /api/computers/sticks': () => ({
      version: '0.2.31',
      network: {
        url: 'https://download.example.com/net.img',
        size: 1048576,
        sha256: 'a'.repeat(64),
      },
      full: { url: 'https://download.example.com/full.img', size: 2097152, sha256: 'b'.repeat(64) },
    }),
  });
  const { user } = open('/computers', { is_admin: true });

  expect(await screen.findByText('Nema računala kojima upravljate.')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Dodaj računalo' }));
  const dialog = await screen.findByRole('dialog', { name: 'Dodaj računalo' });
  await user.type(within(dialog).getByLabelText('Naziv računala'), 'recepcija');
  await user.selectOptions(within(dialog).getByLabelText('Mreža'), 'static');
  await user.type(within(dialog).getByLabelText('Adresa s maskom'), '192.0.2.20/24');
  expect(
    (within(dialog).getByRole('button', { name: 'Izradi datoteku' }) as HTMLButtonElement).disabled,
  ).toBe(true);
  await user.type(within(dialog).getByLabelText('Pristupnik'), '192.0.2.1');
  await user.type(within(dialog).getByLabelText('DNS'), '192.0.2.1, 9.9.9.9');
  await user.type(within(dialog).getByLabelText('Wi-Fi mreža'), 'Ured');
  await user.type(within(dialog).getByLabelText('Lozinka Wi-Fi mreže'), 'lozinka-ureda');
  await user.type(within(dialog).getByLabelText('Lozinka računa admin'), 'admin lozinka');
  await user.type(within(dialog).getByLabelText('Ponovite lozinku'), 'admin lozinka');
  await user.click(within(dialog).getByRole('button', { name: 'Izradi datoteku' }));

  expect(await within(dialog).findByText('ABCD-EFGH-JKMN-WXYZ')).toBeTruthy();
  expect(sent).toEqual([
    {
      language: 'hr',
      keyboard: '',
      role: 'workstation',
      hostname: 'recepcija',
      network: '192.0.2.20/24 gateway 192.0.2.1 dns 192.0.2.1 9.9.9.9',
      wifi: 'Ured',
      wifi_password: 'lozinka-ureda',
      ssh_key: [],
      password: 'admin lozinka',
      erase: false,
    },
  ]);
  await user.click(within(dialog).getByRole('button', { name: 'Preuzmi install.conf' }));
  expect(saved.map((each) => each.name)).toEqual(['install.conf']);
  expect(await saved[0].file.text()).toContain('language = hr');
  expect(await within(dialog).findByRole('link', { name: 'Puni stick' })).toBeTruthy();
});

test("a machine's tabs lead to its pages from any of them", async () => {
  let ignored: Record<string, string> = {};
  serve({
    'PATCH /api/computers/:id': async (request) => {
      expect(await request.json()).toEqual({ ignored: ['pool:tank'] });
      ignored = { 'pool:tank': 'Pool tank is degraded' };
      return new Response(null, { status: 204 });
    },
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/computers': () => ({
      computers: [computer],
      orphaned: [],
      codes: [],
      can_add: false,
      order: [],
      taskbar: office,
    }),
    'GET /api/computers/:id': () => ({
      ...computer,
      ignored,
      managers: [ivo],
      persons: [],
      openings: [],
    }),
    'GET /api/computers/:id/agent/v1/machine': () =>
      Response.json({ error: 'computer_offline' }, { status: 503 }),
    'GET /api/computers/:id/cloud': () => ({ ready: [], signed: null }),
    'GET /api/computers/:id/agent/v1/hardware': () =>
      Response.json({ error: 'computer_offline' }, { status: 503 }),
    'GET /api/computers/:id/agent/v1/alerts': () => [
      {
        id: 'pool:tank',
        kind: 'pool',
        subject: 'tank',
        severity: 'critical',
        text: 'Pool tank is degraded',
        raised_at: '2026-11-26T13:00:00Z',
      },
      {
        id: 'update',
        kind: 'update',
        subject: '',
        severity: 'warning',
        text: 'A restart applies 1.0.5',
        raised_at: '2026-11-26T13:00:00Z',
      },
    ],
  });
  open(`/computers/${ID}/storage`);

  // Of the machine's faults the one settled on this page stands above it.
  const faults = within(await screen.findByRole('region', { name: 'Upozorenja' }));
  expect(faults.getAllByRole('listitem')).toHaveLength(1);
  expect(faults.getByText('Pool tank is degraded').closest('a')).toBeNull();

  const tabs = await screen.findByRole('navigation', { name: 'Stranice računala' });
  const href = (name: string) => within(tabs).getByRole('link', { name }).getAttribute('href');
  expect(href('Pregled')).toBe(`/computers/${ID}`);
  expect(href('Prostor')).toBe(`/computers/${ID}/storage`);
  expect(href('Sustav')).toBe(`/computers/${ID}/system`);

  // An ignored fault leaves the page it is settled on, as long as it says what it said.
  fireEvent.click(await rowMenuItem(faults.getAllByRole('listitem')[0], 'Zanemari'));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Upozorenja' })).toBeNull());
});

test('the list says what each computer is and what slows it; removing it offers its only key', async () => {
  serve({
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/computers': () => ({
      computers: [desk],
      orphaned: [],
      codes: [],
      can_add: false,
      order: [],
      taskbar: office,
    }),
    'GET /api/computers/summary': () => ({
      [ID]: { ...quiet, causes: [{ resource: 'cpu', level: 'congested', text: 'CPU waits' }] },
    }),
    'GET /api/computers/:id': () => ({ ...desk, managers: [ivo], persons: [], openings: [] }),
    'GET /api/computers/:id/agent/v1/machine': () =>
      Response.json({ error: 'computer_offline' }, { status: 503 }),
    'GET /api/computers/:id/agent/v1/seat/help': () => ({ version: 0, request: null }),
    'GET /api/people': () => ({ users: [ivo, ana], groups: [] }),
    'POST /api/computers/:id/secrets/recovery-key': () => ({
      value: '12345678901234567890',
      at: computer.recovery_key_at,
    }),
  });
  const { user } = open(`/computers/${ID}/system`);

  const side = await screen.findByRole('navigation', { name: 'Infra' });
  expect(await within(side).findByText('Ponistra OS 0.3.4 · stabilni')).toBeTruthy();
  expect(await within(side).findByText('Zagušeno')).toBeTruthy();

  await user.click((await screen.findAllByRole('button', { name: 'Radnje' }))[0]);
  await user.click(await screen.findByRole('menuitem', { name: 'Ukloni iz Ponistre' }));
  const dialog = await screen.findByRole('alertdialog');
  expect(within(dialog).getByText(/jedina kopija/)).toBeTruthy();
  await user.click(within(dialog).getByRole('button', { name: 'Otvori ključ' }));
  expect(await within(dialog).findByText('1234')).toBeTruthy();
  expect(within(dialog).getByText('7890')).toBeTruthy();
});

test("a manager names a workstation's users and gives it a taskbar of its own", async () => {
  const sent: unknown[] = [];
  const seated: unknown[] = [];
  serve({
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/network/sites': () => ({ sites: [], computers: [] }),
    'GET /api/computers': () => ({
      computers: [desk],
      orphaned: [],
      codes: [],
      can_add: true,
      order: [],
      taskbar: office,
    }),
    'GET /api/computers/summary': () => ({}),
    'GET /api/computers/:id': () => ({
      ...desk,
      managers: [ivo],
      persons: [],
      openings: [],
    }),
    'GET /api/computers/:id/agent/v1/machine': () =>
      Response.json({ error: 'computer_offline' }, { status: 503 }),
    'GET /api/computers/:id/agent/v1/seat/help': () => ({ version: 0, request: null }),
    'GET /api/people': () => ({ users: [ivo, ana], groups: [] }),
    'PATCH /api/computers/:id': async (request) => {
      sent.push(await request.json());
      return { unsent: [] };
    },
    'PUT /api/computers/taskbar': async (request) => {
      sent.push(await request.json());
      return { unsent: ['recepcija'] };
    },
    'POST /api/computers/:id/persons': async (request) => {
      seated.push(await request.json());
      return new Response(null, { status: 204 });
    },
  });
  const { user } = open(`/computers/${ID}/system`);

  await user.click(await screen.findByRole('button', { name: 'Novi korisnik' }));
  const newUser = await screen.findByRole('combobox', { name: 'Novi korisnik' });
  await within(newUser).findByRole('option', { name: 'Ana Horvat' });
  await user.selectOptions(newUser, 'Ana Horvat');
  await user.click(within(newUser.closest('form')!).getByRole('button', { name: 'Dodaj' }));
  await waitFor(() => expect(seated).toEqual([{ user: 2 }]));

  expect(screen.queryByRole('combobox', { name: 'Korisnik radne stanice' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Vlastiti popis' }));
  await waitFor(() => expect(sent).toEqual([{ taskbar: office }]));

  await user.click(screen.getByRole('link', { name: 'Traka radnih stanica' }));
  await user.click(await screen.findByRole('button', { name: 'Dodaj aplikaciju' }));
  await user.selectOptions(screen.getByLabelText('Stranica'), 'Pošta');
  await user.click(screen.getByRole('button', { name: 'Dodaj' }));
  await waitFor(() =>
    expect(sent[1]).toEqual({
      apps: [...office, { id: 'mail', name: 'Pošta', kind: 'ponistra-path', target: '/mail' }],
    }),
  );
  expect(await screen.findByText(/recepcija/, { selector: '[role=alert]' })).toBeTruthy();
});

test('a computer installed anew shows its old record replaced', async () => {
  const old = {
    ...desk,
    id: OLD,
    name: 'stari-stol',
    title: 'Stari stol',
    connected: false,
    replaced_by: 'Recepcija',
  };
  serve({
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/computers': () => ({
      computers: [desk, old],
      orphaned: [],
      codes: [],
      can_add: false,
      order: [],
      taskbar: office,
    }),
    'GET /api/computers/summary': () => ({}),
    'GET /api/computers/:id': () => ({ ...old, managers: [ivo], persons: [], openings: [] }),
    'GET /api/computers/:id/agent/v1/machine': () =>
      Response.json({ error: 'computer_offline' }, { status: 503 }),
    'GET /api/computers/:id/agent/v1/seat/help': () => ({ version: 0, request: null }),
    'GET /api/people': () => ({ users: [ivo, ana], groups: [] }),
  });
  open(`/computers/${OLD}/system`);

  const side = await screen.findByRole('navigation', { name: 'Infra' });
  expect(await within(side).findByText('Zamijenjeno računalom Recepcija')).toBeTruthy();
  expect(await screen.findByRole('heading', { name: 'Stari stol' })).toBeTruthy();
  expect(screen.getAllByText('Zamijenjeno računalom Recepcija')).toHaveLength(2);
});

test('removing the last computer from its page leaves an empty list, not a refusal', async () => {
  let removed = false;
  serve({
    'GET /api/computers/:id/agent/v1/guests': () =>
      Response.json({ error: 'computer_offline' }, { status: 503 }),
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/computers': () => ({
      computers: removed ? [] : [{ ...computer, recovery_key_at: null }],
      orphaned: [],
      codes: [],
      can_add: false,
      order: [],
      taskbar: office,
    }),
    'GET /api/computers/:id': () =>
      removed
        ? Response.json({ error: 'not_found' }, { status: 404 })
        : { ...computer, recovery_key_at: null, managers: [ivo], persons: [], openings: [] },
    'GET /api/computers/:id/agent/v1/machine': () =>
      Response.json({ error: 'computer_offline' }, { status: 503 }),
    'GET /api/people': () => ({ users: [ivo, ana], groups: [] }),
    'DELETE /api/computers/:id': () => {
      removed = true;
    },
  });
  const { user } = open(`/computers/${ID}/system`);

  await user.click((await screen.findAllByRole('button', { name: 'Radnje' }))[0]);
  await user.click(await screen.findByRole('menuitem', { name: 'Ukloni iz Ponistre' }));
  const dialog = await screen.findByRole('alertdialog');
  await user.click(within(dialog).getByRole('button', { name: 'Ukloni' }));
  expect(await screen.findByText('Nema računala kojima upravljate.')).toBeTruthy();
  expect(screen.queryByText('Računalo nije pronađeno.')).toBeNull();
});

const base = {
  ...desk,
  facts: { machine: { os: { variant: 'base' } }, image: { role: 'server', channel: 'stable' } },
};
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3600e3).toISOString();

test('the left column is grouped and each group is put in an order of its own', async () => {
  const named = (from: object, id: string) => ({ ...from, id, name: id, title: id });
  let order = ['vrt', 'a/dok'];
  const sent: string[][] = [];
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/network/sites': () => ({
      sites: [{ id: 8, name: 'Ured', machines: [{ computer: 'vrt' }] }],
      computers: [],
    }),
    'GET /api/computers/summary': () => ({}),
    'GET /api/computers': () => ({
      computers: [named(base, 'arhiva'), named(desk, 'blagajna'), named(base, 'vrt')],
      orphaned: [],
      codes: [],
      can_add: true,
      order,
      taskbar: office,
    }),
    'GET /api/containers/all': () => ({
      hosts: [
        { host: 'nas', name: 'nas', failed: [], counts: { total: 4, running: 4, failed: 0 } },
      ],
    }),
    'PUT /api/computers/order': async (request) => {
      const { ids } = (await request.json()) as { ids: string[] };
      sent.push(ids);
      order = [...ids, 'a/dok'];
    },
  });
  const { user } = open('/computers', { is_admin: true });

  const side = within(await screen.findByRole('navigation', { name: 'Infra' }));
  const rows = (group: string) =>
    within(side.getByRole('region', { name: group }))
      .getAllByRole('listitem')
      .map((row) => within(row).getByRole('link').getAttribute('href'));
  await side.findByRole('link', { name: /vrt/ });
  const diagram = within(await screen.findByRole('region', { name: 'Infrastruktura' }));
  expect((await diagram.findByRole('link', { name: 'Ured' })).getAttribute('href')).toBe(
    '/computers/sites/8?tab=map',
  );
  expect(side.queryByRole('link', { name: /nas/ })).toBeNull();
  await user.click(side.getByRole('link', { name: 'Kontejneri' }));
  expect(await side.findByRole('link', { name: /nas/ })).toBeTruthy();
  expect(rows('Poslužitelji')).toEqual(['/computers/vrt', '/computers/arhiva']);
  expect(rows('Radne stanice')).toEqual(['/computers/blagajna']);

  const menuOf = (name: RegExp) =>
    user.pointer({ keys: '[MouseRight]', target: side.getByRole('link', { name }) });
  await menuOf(/vrt/);
  expect(
    (await screen.findByRole('menuitem', { name: 'Premjesti gore' })).getAttribute('aria-disabled'),
  ).toBe('true');
  await user.click(screen.getByRole('menuitem', { name: 'Premjesti dolje' }));
  await waitFor(() => expect(sent).toEqual([['arhiva', 'vrt', 'blagajna']]));
  expect(rows('Poslužitelji')).toEqual(['/computers/arhiva', '/computers/vrt']);

  const row = (name: RegExp) => side.getByRole('link', { name }).closest('li')!;
  const dataTransfer = {
    types: [],
    clearData() {},
    setData() {},
    effectAllowed: '',
    dropEffect: '',
  };
  const drop = (from: RegExp, onto: RegExp) => {
    fireEvent.dragStart(row(from), { dataTransfer });
    fireEvent.dragOver(row(onto), { dataTransfer });
    fireEvent.drop(row(onto), { dataTransfer });
  };
  drop(/vrt/, /blagajna/);
  drop(/vrt/, /arhiva/);
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]).toEqual(['vrt', 'arhiva', 'blagajna']);
});

test('the first page shows what cannot wait, then a line for every computer and Docker host', async () => {
  const named = (id: string, name: string, more: object) => ({
    ...base,
    id,
    name,
    title: name,
    ...more,
  });
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/network/sites': () => ({ sites: [], computers: [] }),
    'GET /api/computers': () => ({
      computers: [
        named('a', 'arhiva', {}),
        { ...desk, id: 'b', name: 'blagajna', title: 'blagajna', connected: false },
        named('c', 'cvor', {
          alerts: [
            {
              id: 'guest-updates:web',
              kind: 'guest-updates',
              subject: 'web',
              severity: 'warning',
              text: 'Guest web waits for a restart',
              raised_at: hoursAgo(2),
            },
            {
              id: 'disk:sda',
              kind: 'disk',
              subject: 'sda',
              severity: 'critical',
              text: 'sda fails SMART',
              raised_at: hoursAgo(1),
            },
            {
              id: 'older',
              severity: 'warning',
              text: 'From an older agent',
              raised_at: hoursAgo(1),
            },
          ],
        }),
        named('d', 'dvor', { connected: false }),
      ],
      orphaned: [],
      codes: [],
      can_add: false,
      order: [],
      taskbar: office,
    }),
    'GET /api/computers/summary': () => ({
      a: { ...quiet, cpu: null },
      c: {
        ...quiet,
        guests: { running: 2, total: 3, down: 1 },
        backup: { set: true, last: hoursAgo(3), failed: 1 },
        alone: 'disconnected',
        copies: {
          standby: 1,
          last: hoursAgo(2),
          kept: 1,
          away: [{ guest: 'web', target: 'pair-b' }],
          leads: ['files'],
          held: [{ guest: 'web', why: 'the copy has run on pair-b' }],
        },
      },
    }),
    'GET /api/containers/all': () => ({
      hosts: [
        {
          host: 'c/dok',
          name: 'cvor / dok',
          computer: 'c',
          guest: 'dok',
          failed: [{ id: 'x', name: 'baza', status: 'Exited (1)' }],
          counts: { total: 9, running: 7, failed: 1 },
        },
        { host: 'nas', name: 'nas', failed: [], counts: { total: 4, running: 4, failed: 0 } },
      ],
    }),
    'GET /api/computers/c/agent/v1/alerts': () => [],
    'GET /api/computers/c/agent/v1/machine': () => ({}),
    'GET /api/computers/c/agent/v1/hardware': () => ({ disks: [], pools: [] }),
    'GET /api/computers/c/agent/v1/tasks': () => [],
    'GET /api/computers/c/agent/v1/guests/web/updates': () => ({}),
  });
  open('/computers', { is_admin: true });

  const cvor = await screen.findByRole('article', { name: 'cvor' });
  await within(cvor).findByText('7 / 9');
  const diagram = within(screen.getByRole('region', { name: 'Infrastruktura' }));
  expect(diagram.getByRole('link', { name: 'dok' }).getAttribute('href')).toBe(
    '/computers/c/guests/dok',
  );
  expect(diagram.getByRole('link', { name: 'nas' }).getAttribute('href')).toBe(
    '/computers/containers/nas',
  );
  expect(screen.getAllByRole('article').map((each) => each.getAttribute('aria-label'))).toEqual([
    'arhiva',
    'cvor',
    'dvor',
    'nas',
    'blagajna',
  ]);
  const urgent = within(screen.getByRole('region', { name: 'Traži pozornost' }));
  // Each in the line a fault has everywhere; a failed backup is told by the machine's own alert.
  await urgent.findAllByRole('button', { name: 'Radnje' });
  expect(urgent.getAllByRole('listitem').map((each) => each.textContent)).toEqual([
    expect.stringMatching(/^Kritičnocvor · sda fails SMART\d/),
    expect.stringMatching(/^Upozorenjecvor · Guest web waits for a restart\d/),
    expect.stringMatching(/^Upozorenjecvor · From an older agent\d/),
    'Kritičnocvor · Pričuvna instalacija nije spojena.',
    'Upozorenjecvor · Vodi drugo računalo: web → pair-b',
    'Upozorenjecvor · Vodi kopije: files',
    'Upozorenjecvor · Zadržan web (the copy has run on pair-b)',
    expect.stringMatching(/^Kritičnodvor · Nije povezano26\. stu 2026\./),
    'Kritičnocvor / dok · Kontejneri koji ne rade: Baza',
  ]);
  // A line opens the page its fault is settled on, the overview where the agent names no kind.
  expect(
    urgent
      .getAllByRole('listitem')
      .slice(0, 4)
      .map((each) => within(each).getAllByRole('link')[0].getAttribute('href')),
  ).toEqual([
    '/computers/c/storage',
    '/computers/c/guests/web?tab=details',
    '/computers/c',
    '/health',
  ]);
  expect(urgent.getByRole('link', { name: 'Baza' }).getAttribute('href')).toBe(
    '/computers/containers/c/dok/c/baza',
  );

  const tile = (card: HTMLElement, name: RegExp) => within(card).getByRole('link', { name });
  expect(tile(cvor, /^CPU|^Procesor/).getAttribute('href')).toBe('/computers/c/pressure');
  expect(tile(cvor, /^Gosti\s*2 \/ 3/).getAttribute('href')).toBe('/computers/c/guests');
  expect(tile(cvor, /^Sigurnosna kopija\s*prije 3 sata/)).toBeTruthy();
  expect(tile(cvor, /^Memorija\s*4,0 \/ 10,0$/)).toBeTruthy();
  expect(tile(cvor, /^Disk\s*30,0 \/ 100,0/).getAttribute('href')).toBe('/computers/c/storage');

  // A guest that should run and does not turns the count red; the alerts stand above the lines.
  expect(within(tile(cvor, /^Gosti\s*2 \/ 3/)).getByText('2 / 3').className).toContain(
    'text-danger',
  );

  const arhiva = screen.getByRole('article', { name: 'arhiva' });
  expect(within(arhiva).queryByText('Sve radi')).toBeNull();
  expect(tile(arhiva, /^Procesor\s*—/)).toBeTruthy();
  expect(tile(arhiva, /^Gosti\s*—/)).toBeTruthy();
  const dvor = screen.getByRole('article', { name: 'dvor' });
  expect(within(dvor).getByText(/^Nije povezano · zadnji put/)).toBeTruthy();
  expect(within(dvor).getAllByRole('link')).toHaveLength(1);
  const nas = screen.getByRole('article', { name: 'nas' });
  expect(tile(nas, /4 \/ 4/).getAttribute('href')).toBe('/computers/containers/nas');
});

test("a machine's guest copies cannot be started through Ponistra", async () => {
  serve({
    'GET /api/computers': () => ({
      computers: [base],
      orphaned: [],
      codes: [],
      can_add: false,
      order: [],
      taskbar: office,
    }),
    'GET /api/computers/summary': () => ({ [ID]: quiet }),
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/computers/:id': () => ({ ...base, managers: [ivo], persons: [], openings: [] }),
    'GET /api/computers/:id/agent/v1/machine': () => ({
      hostname: 'pair-a',
      machine_id: 'm',
      boot_id: 'b',
      booted_at: '2026-11-25T08:00:00Z',
      os: { name: 'Ponistra OS', image: 'base', version: '0.2.68', variant: 'base', kernel: '6' },
      hardware: {},
      security: {},
    }),
    'GET /api/computers/:id/agent/v1/guests': () => [],
    'GET /api/computers/:id/agent/v1/recipes': () => [],
    'GET /api/computers/:id/agent/v1/isos': () => [],
    'GET /api/computers/:id/agent/v1/image': () => ({}),
    'GET /api/computers/:id/agent/v1/backup': () => ({ rule: null, guests: [], datasets: [] }),
    'GET /api/computers/:id/agent/v1/transfer/standby': () => [],
    'GET /api/computers/:id/agent/v1/transfer/targets': () => [],
    'GET /api/computers/:id/targets': () => [],
    'GET /api/computers/:id/installations': () => [],
    'GET /api/computers/:id/agent/v1/transfer/copies': () => [
      {
        guest: 'mail',
        source: 'pair-b',
        at: hoursAgo(1),
        start: 'manual',
        running: false,
        source_answers: false,
      },
    ],
  });
  open(`/computers/${ID}/guests`);

  const copies = await screen.findByRole('region', { name: 'Pričuvne kopije na ovom računalu' });
  expect(within(copies).getByText('Mail')).toBeTruthy();
  expect(within(copies).queryByRole('button', { name: 'Pokreni pričuvu' })).toBeNull();
  // What is wrong stands under Alerts, not again under the computer's name.
  expect(screen.queryByText('Sve radi')).toBeNull();
});

test('the guests that carry Ponistra stand first, in a group of their own, with their roles', async () => {
  const guest = (name: string, address: string) => ({
    name,
    kind: 'container',
    status: 'Running',
    recipe: 'app',
    addresses: [{ address, interface: 'eth0' }],
  });
  serve({
    'GET /api/computers': () => ({
      computers: [base],
      orphaned: [],
      codes: [],
      can_add: false,
      order: [],
      taskbar: office,
    }),
    'GET /api/computers/summary': () => ({ [ID]: quiet }),
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/computers/:id': () => ({ ...base, managers: [ivo], persons: [], openings: [] }),
    'GET /api/computers/:id/agent/v1/machine': () => ({
      hostname: 'pair-a',
      machine_id: 'm',
      boot_id: 'b',
      booted_at: '2026-11-25T08:00:00Z',
      os: { name: 'Ponistra OS', image: 'base', version: '0.2.68', variant: 'base', kernel: '6' },
      hardware: {},
      security: {},
    }),
    'GET /api/computers/:id/agent/v1/guests': () => [
      guest('wiki', '10.0.0.5/24'),
      guest('pricuva', '10.0.0.20/24'),
      guest('ponistra', '10.0.0.10/24'),
    ],
    'GET /api/computers/:id/agent/v1/recipes': () => [{ id: 'app', title: 'App', group: 'apps' }],
    'GET /api/computers/:id/agent/v1/isos': () => [],
    'GET /api/computers/:id/agent/v1/image': () => ({}),
    'GET /api/computers/:id/agent/v1/pressure': () => ({ guests: [] }),
    'GET /api/computers/:id/agent/v1/backup': () => ({ rule: null, guests: [], datasets: [] }),
    'GET /api/computers/:id/agent/v1/transfer/standby': () => [],
    'GET /api/computers/:id/agent/v1/transfer/targets': () => [],
    'GET /api/computers/:id/targets': () => [],
    'GET /api/computers/:id/installations': () => [
      { guest: 'pricuva', role: 'standby' },
      { guest: 'ponistra', role: 'primary' },
    ],
    'GET /api/computers/:id/agent/v1/transfer/copies': () => [],
  });
  open(`/computers/${ID}/guests`);

  await screen.findByText('Glavna');
  const headings = screen.getAllByRole('heading', { level: 3 }).map((each) => each.textContent);
  expect(headings.slice(0, 2)).toEqual(['Sustav', 'Aplikacije']);
  const rows = screen
    .getAllByRole('link')
    .map((each) => each.textContent)
    .filter((text) => ['Ponistra', 'Pricuva', 'Wiki'].includes(text ?? ''));
  expect(rows).toEqual(['Ponistra', 'Pricuva', 'Wiki']);
  expect(screen.getByText('Pričuvna')).toBeTruthy();
});

test("a drive signed in to comes back to the rule's form and is set with the rule", async () => {
  const saved: unknown[] = [];
  serve({
    'GET /api/computers': () => ({
      computers: [base],
      orphaned: [],
      codes: [],
      can_add: false,
      order: [],
      taskbar: office,
    }),
    'GET /api/computers/summary': () => ({ [ID]: quiet }),
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/computers/:id': () => ({ ...base, managers: [ivo], persons: [], openings: [] }),
    'GET /api/computers/:id/cloud': () => ({
      ready: ['onedrive'],
      signed: { drive: 'onedrive', account: 'kopije@example.com' },
    }),
    'PUT /api/computers/:id/cloud': async (request) => {
      saved.push(await request.json());
      return {};
    },
    'GET /api/computers/:id/agent/v1/machine': () => ({
      hostname: 'pair-a',
      machine_id: 'm',
      boot_id: 'b',
      booted_at: '2026-11-25T08:00:00Z',
      os: { name: 'Ponistra OS', image: 'base', version: '0.2.68', variant: 'base', kernel: '6' },
      hardware: {},
      security: {},
    }),
    'GET /api/computers/:id/agent/v1/backup': () => ({ rule: null, guests: [], datasets: [] }),
    'GET /api/computers/:id/agent/v1/backup/disks': () => [],
    'GET /api/computers/:id/agent/v1/datasets': () => [],
    'GET /api/computers/:id/agent/v1/hardware': () =>
      Response.json({ error: 'computer_timeout' }, { status: 504 }),
    'GET /api/computers/:id/agent/v1/resources': () =>
      Response.json({ error: 'computer_timeout' }, { status: 504 }),
  });
  const { user } = open(`/computers/${ID}/backups?backup=onedrive`);

  const dialog = within(await screen.findByRole('dialog', { name: 'Postavi kopije' }));
  expect(await dialog.findByText('kopije@example.com')).toBeTruthy();
  await user.click(dialog.getByRole('button', { name: 'Spremi' }));
  await waitFor(() =>
    expect(saved).toEqual([
      {
        repository: 'rclone:onedrive:ponistra/pair-a',
        at: '01:30',
        keep: { hourly: 24, daily: 7, weekly: 4, monthly: 12 },
        test: '7d',
        datasets: [],
        env: { RCLONE_TPSLIMIT: '10' },
      },
    ]),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

test('the alarms stand on one page: what is wrong, what a server watches and what is told of it', async () => {
  const sent: unknown[] = [];
  const ignored: unknown[] = [];
  const other = { id: OLD, name: 'drugi', address: '192.168.1.20', on: false };
  let watch = {
    telegram: true,
    ponistra: false,
    reachable: true,
    computers: [other],
    state: 'ok',
    targets: [] as object[],
    error: '',
  };
  const server = { ...computer, connected: true, alerts: [] };
  serve({
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/network/sites': () => ({ sites: [], computers: [] }),
    'GET /api/computers/summary': () => ({}),
    'GET /api/computers': () => ({
      computers: [server, { ...server, id: OLD, name: 'drugi', title: 'drugi' }],
      orphaned: [],
      codes: [],
      can_add: true,
      order: [],
      taskbar: office,
    }),
    'GET /api/computers/:id': (_, { id }) => ({
      ...server,
      id,
      managers: [ivo],
      persons: [],
      openings: [],
      ignored: { units: 'nginx.service stopped' },
    }),
    'GET /api/computers/:id/agent/v1/machine': () =>
      Response.json({ error: 'computer_timeout' }, { status: 504 }),
    'GET /api/computers/:id/agent/v1/guests': () => [
      { name: 'web', status: 'Running', autostart: true },
      { name: 'kopija', status: 'Stopped', autostart: true, standby_copy: {} },
      { name: 'lab', status: 'Stopped', autostart: false },
    ],
    'GET /api/computers/:id/agent/v1/alerts': () => [
      {
        id: 'units',
        kind: 'units',
        subject: '',
        severity: 'warning',
        text: 'nginx.service failed',
        raised_at: '2026-12-08T08:00:00Z',
      },
    ],
    'GET /api/health/problems': () => ({
      problems: [
        {
          id: 1,
          source: 'watches',
          key: '7/down',
          name: 'Web',
          text: 'Odbija vezu.',
          critical: true,
          url: '/computers/watches/7',
          since: '2026-12-08T08:00:00Z',
        },
        {
          id: 2,
          source: 'watches',
          key: '3/container:shop',
          name: 'Daleki',
          text: 'Kontejner shop ne radi: exited',
          critical: true,
          url: '/computers/servers/3',
          since: '2026-12-08T08:00:00Z',
        },
        {
          id: 3,
          source: 'computers',
          key: `${ID}/alert/units`,
          name: 'Recepcija',
          text: 'nginx.service failed',
          critical: false,
          url: `/computers/${ID}`,
          since: '2026-12-08T08:00:00Z',
        },
      ],
    }),
    'GET /api/watches/:id': () => ({
      id: 3,
      kind: 'server',
      name: 'Daleki',
      listening: true,
      outdated: false,
      faults: [],
      ignored: [],
    }),
    'PATCH /api/watches/:id': async (request) => {
      ignored.push(await request.json());
      return {};
    },
    'GET /api/push/telegram': () => ({ on: true, hint: 'x', chat: '1', lost: false, error: '' }),
    'GET /api/health/monitor': () => ({ url: '', called_at: null, error: '' }),
    'PATCH /api/computers/:id': async (request) => {
      sent.push(await request.json());
    },
    'GET /api/computers/:id/watch': () => watch,
    'PUT /api/computers/:id/watch': async (request) => {
      sent.push(await request.json());
      watch = { ...watch, computers: [{ ...other, on: true }], state: 'unsupported' };
      return watch;
    },
  });
  const { user } = open('/computers/alarms', { is_admin: true });
  const problem = await screen.findByRole('link', { name: 'Web · Odbija vezu.' });
  expect(problem.getAttribute('href')).toBe('/computers/watches/7');
  const wrong = within(screen.getByRole('region', { name: 'Problemi' }));
  const lines = wrong.getAllByRole('listitem');
  expect(within(lines[1]).getAllByRole('button')[0].textContent).toBe('Pokreni');
  await user.click(await rowMenuItem(lines[1], 'Zanemari'));
  await waitFor(() => expect(ignored).toEqual([{ ignore: 'container:shop' }]));
  const machine = await within(lines[2]).findByRole('link', {
    name: 'Recepcija · nginx.service failed',
  });
  expect(machine.getAttribute('href')).toBe(`/computers/${ID}`);
  await screen.findByRole('region', { name: 'Kritični kvarovi na Telegram' });
  const told = screen.getByRole('region', { name: 'Javljaj kvarove' });
  const alarms = within(told).getByRole('region', { name: 'Recepcija' });
  await user.click(await within(alarms).findByLabelText('Ne radi gost Web'));
  expect(within(alarms).queryByLabelText(/kopija|lab/)).toBeNull();
  await waitFor(() => expect(sent).toEqual([{ quiet_guests: ['web'] }]));

  const watches = screen.getByRole('region', { name: 'Poslužitelji nadziru' });
  await user.click(await within(watches).findByLabelText('Recepcija: drugi'));
  await within(watches).findAllByText('Inačica Ponistra OS-a na poslužitelju ne može nadzirati.');
  expect(sent[1]).toEqual({ ponistra: false, computers: { [OLD]: '192.168.1.20' } });

  await user.click(
    within(watches).getByRole('button', { name: 'Recepcija: Adresa poslužitelja drugi' }),
  );
  const address = await screen.findByRole('textbox', { name: 'Adresa poslužitelja drugi' });
  expect(screen.getByRole('button', { name: 'Spremi' })).toHaveProperty('disabled', true);
  await user.clear(address);
  await user.type(address, '10.0.0.2');
  await user.click(screen.getByRole('button', { name: 'Spremi' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(sent[2]).toEqual({ ponistra: false, computers: { [OLD]: '10.0.0.2' } });

  const units = within(screen.getByRole('region', { name: 'Problemi' })).getAllByRole(
    'listitem',
  )[2];
  await user.click(await rowMenuItem(units, 'Zanemari'));
  await waitFor(() => expect(sent[3]).toEqual({ ignored: ['units'] }));
});

test('a computer is renamed from a press on its name, and an older image says it cannot', async () => {
  const sent: unknown[] = [];
  let old = true;
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/network/sites': () => ({ sites: [], computers: [] }),
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/computers/summary': () => ({}),
    'GET /api/computers': () => ({
      computers: [desk],
      orphaned: [],
      codes: [],
      can_add: false,
      order: [],
      taskbar: office,
    }),
    'GET /api/computers/:id': () => ({ ...desk, managers: [ivo], persons: [], openings: [] }),
    'GET /api/computers/:id/agent/v1/machine': () =>
      Response.json({ error: 'computer_offline' }, { status: 503 }),
    'GET /api/computers/:id/agent/v1/pressure/history': () =>
      Response.json({ error: 'computer_offline' }, { status: 503 }),
    'PUT /api/computers/:id/agent/v1/machine/title': async (request) => {
      if (old) return Response.json({ error: 'not found' }, { status: 404 });
      sent.push(await request.json());
      return {};
    },
  });
  const { user } = open(`/computers/${ID}`);
  await user.pointer({
    keys: '[MouseRight]',
    target: await screen.findByRole('heading', { level: 1, name: desk.title }),
  });
  await user.click(await screen.findByRole('menuitem', { name: 'Preimenuj' }));
  const dialog = within(await screen.findByRole('dialog'));
  await user.type(dialog.getByLabelText('Naziv'), ' Prijam ');
  await user.click(dialog.getByRole('button', { name: 'Preimenuj' }));
  expect(await dialog.findByText(/to još ne podržava/)).toBeTruthy();
  old = false;
  await user.click(dialog.getByRole('button', { name: 'Preimenuj' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(sent).toEqual([{ title: 'Prijam' }]);
});

test('an administrator sends critical faults to Telegram, hears why a test fails and sets the monitor', async () => {
  const sent: unknown[] = [];
  let telegram = { on: false, hint: '', chat: '', lost: false, error: '' };
  let monitor = { url: '', called_at: null, error: '' };
  serve({
    'GET /api/watches': () => ({ watches: [] }),
    'GET /api/network/sites': () => ({ sites: [], computers: [] }),
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/health/problems': () => ({ problems: [] }),
    'GET /api/computers': () => ({
      computers: [],
      orphaned: [],
      codes: [],
      can_add: true,
      order: [],
      taskbar: office,
    }),
    'GET /api/push/telegram': () => telegram,
    'PUT /api/push/telegram': async (request) => {
      sent.push(await request.json());
      return (telegram = { ...telegram, on: true, hint: 'wxyz', chat: '-100' });
    },
    'POST /api/push/telegram/test': () => ({ error: 'Bad Request: chat not found' }),
    'GET /api/health/monitor': () => monitor,
    'PUT /api/health/monitor': async (request) => {
      const { url } = await request.json();
      return (monitor = { ...monitor, url });
    },
  });
  const { user } = open('/computers/alarms', { is_admin: true });
  const section = await screen.findByRole('region', { name: 'Kritični kvarovi na Telegram' });
  await user.click(await within(section).findByRole('button', { name: 'Postavi…' }));
  const form = screen.getByRole('dialog');
  expect(within(form).getByRole('button', { name: 'Spremi' })).toHaveProperty('disabled', true);
  await user.type(within(form).getByLabelText('Token bota'), '123:abc');
  await user.type(within(form).getByLabelText('ID razgovora'), '-100');
  await user.click(within(form).getByRole('button', { name: 'Spremi' }));
  await within(section).findByText('Uključeno · -100');
  expect(sent).toEqual([{ on: true, token: '123:abc', chat: '-100', language: 'hr' }]);
  await user.click(within(section).getByRole('button', { name: 'Pošalji probnu poruku' }));
  await within(section).findByText(/Bad Request: chat not found/);

  const watched = screen.getByRole('region', { name: 'Vanjski nadzor Ponistre' });
  await user.click(await within(watched).findByRole('button', { name: 'Postavi…' }));
  expect(screen.getByRole('button', { name: 'Spremi' })).toHaveProperty('disabled', true);
  await user.type(screen.getByLabelText('Adresa koju Ponistra poziva'), 'https://hc.test/1');
  await user.click(screen.getByRole('button', { name: 'Spremi' }));
  await within(watched).findByText('Još nije pozvano');
});
