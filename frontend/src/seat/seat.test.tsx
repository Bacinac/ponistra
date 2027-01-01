// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { I18nProvider } from '../i18n/provider';
import { serve } from '../testing';
import { SEAT_ROUTES } from './routes';

const NETWORK = {
  cause: 'no-link',
  ponistra: 'https://ponistra.example.org',
  interfaces: [
    { name: 'enp1s0', wireless: false, carrier: false, addresses: null },
    { name: 'wlan0', wireless: true, carrier: true, addresses: ['fe80::1', '192.0.2.7'] },
  ],
  checked_at: '2026-11-25T17:00:00Z',
};

const WIFI = [
  {
    name: 'wlan0',
    powered: true,
    state: 'disconnected',
    scanning: false,
    networks: [
      { id: 'n1', name: 'Office', security: 'psk', signal: -50, connected: false, known: false },
      { id: 'n2', name: 'Home', security: 'psk', signal: -70, connected: false, known: true },
      { id: 'n3', name: 'Corp', security: '8021x', signal: -60, connected: false, known: false },
    ],
  },
];

const BLUETOOTH = {
  adapters: [{ id: 'hci0', address: '00:11:22:33:44:55', powered: true, discovering: false }],
  devices: [
    {
      id: 'd1',
      adapter: 'hci0',
      address: 'AA:BB:CC:DD:EE:01',
      name: 'Headset',
      icon: 'audio-headset',
      paired: false,
      trusted: false,
      connected: false,
      rssi: -58,
    },
  ],
};

const LOCALE = {
  language: 'en',
  keyboard: 'us',
  on_screen_keyboard: 'auto',
  languages: ['en', 'hr'],
  keyboards: ['us', 'hr'],
};

const LOCAL = { mode: 'local', person: null };

const ANA = {
  account: 'ana@example.com',
  name: 'Ana Horvat',
  profile: 'Person-0123456789ab',
  home: '/var/home/ponistra/Persons/ana@example.com',
  downloads: '/var/home/ponistra/Persons/ana@example.com/Downloads',
};

function show(path = '/') {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider unchosen="en">
        <RouterProvider router={createMemoryRouter(SEAT_ROUTES, { initialEntries: [path] })} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

test('the seat says why Ponistra is missing and joins a Wi-Fi network with its password', async () => {
  localStorage.clear();
  const sent: unknown[] = [];
  serve({
    'GET /v1/seat/person': () => LOCAL,
    'GET /v1/seat/network': () => NETWORK,
    'GET /v1/seat/locale': () => LOCALE,
    'GET /v1/seat/wifi': () => WIFI,
    'GET /v1/seat/bluetooth': () => BLUETOOTH,
    'POST /v1/seat/wifi/connect': async (request) => {
      const body = await request.json();
      sent.push(body);
      return body.passphrase === 'right one'
        ? undefined
        : Response.json({ error: 'wrong passphrase' }, { status: 400 });
    },
  });
  const user = show();

  expect(await screen.findByRole('heading', { name: 'No network' })).toBeTruthy();
  expect(screen.getByText('not connected')).toBeTruthy();
  expect(screen.getByText('192.0.2.7')).toBeTruthy();
  expect(screen.getByText('ponistra.example.org')).toBeTruthy();

  await user.click(await screen.findByRole('button', { name: /Office/ }));
  await user.type(screen.getByLabelText('Password'), 'wrong one');
  await user.click(screen.getByRole('button', { name: 'Connect' }));
  expect(await screen.findByText('Wrong password')).toBeTruthy();
  await user.clear(screen.getByLabelText('Password'));
  await user.type(screen.getByLabelText('Password'), 'right one');
  await user.click(screen.getByRole('button', { name: 'Connect' }));
  await expect
    .poll(() => sent)
    .toEqual([
      { network: 'n1', passphrase: 'wrong one' },
      { network: 'n1', passphrase: 'right one' },
    ]);

  await user.click(screen.getByRole('button', { name: /Home/ }));
  expect(screen.queryByLabelText('Password')).toBeNull();
  await user.click(screen.getByRole('button', { name: /Corp/ }));
  expect(screen.getByText(/needs an enterprise sign-in/)).toBeTruthy();
});

test('a device that asks for a PIN is refused with the reason', async () => {
  localStorage.clear();
  serve({
    'GET /v1/seat/person': () => LOCAL,
    'GET /v1/seat/network': () => ({
      ...NETWORK,
      cause: 'portal',
      portal_url: 'http://portal.example/',
    }),
    'GET /v1/seat/locale': () => LOCALE,
    'GET /v1/seat/wifi': () => [],
    'GET /v1/seat/bluetooth': () => BLUETOOTH,
    'POST /v1/seat/bluetooth/pair': () =>
      Response.json({ error: 'pairing refused' }, { status: 400 }),
  });
  const user = show();

  const portal = await screen.findByRole('link', { name: 'Sign in to the network' });
  expect(portal.getAttribute('href')).toBe('http://portal.example/');
  expect(screen.queryByRole('heading', { name: 'Wi-Fi' })).toBeNull();
  await user.click(screen.getByRole('link', { name: 'Bluetooth' }));
  const bluetooth = await screen.findByRole('region', { name: 'Devices' });
  await user.click(within(bluetooth).getByRole('button', { name: /Headset/ }));
  await user.click(within(bluetooth).getByRole('button', { name: 'Pair' }));
  expect(await screen.findByText(/refused pairing/)).toBeTruthy();
});

test('a screen without the session cookie says it has no access', async () => {
  localStorage.clear();
  const refused = () => Response.json({ error: 'unauthorized' }, { status: 401 });
  serve({
    'GET /v1/seat/person': () => LOCAL,
    'GET /v1/seat/network': refused,
    'GET /v1/seat/locale': refused,
    'GET /v1/seat/wifi': refused,
    'GET /v1/seat/bluetooth': refused,
  });
  show();
  expect(
    await screen.findByRole('heading', {
      name: "This screen has no access to the machine's settings",
    }),
  ).toBeTruthy();
});

const PANEL = {
  name: 'eDP-1',
  description: 'Laptop panel',
  make: 'BOE',
  model: 'NV140',
  serial: '',
  internal: true,
  enabled: true,
  width: 1920,
  height: 1080,
  refresh: 60,
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  modes: [
    { width: 1920, height: 1080, refresh: 60, preferred: true },
    { width: 1280, height: 720, refresh: 60, preferred: false },
  ],
};

const MONITOR = {
  ...PANEL,
  name: 'HDMI-A-1',
  description: 'Office monitor',
  internal: false,
  enabled: false,
  width: 0,
  height: 0,
  refresh: 0,
  modes: [
    { width: 2560, height: 1440, refresh: 59.95, preferred: true },
    { width: 2560, height: 1440, refresh: 75, preferred: false },
  ],
};

test('the display map selects one screen and places it using its rotated, scaled size', async () => {
  localStorage.clear();
  const sent: unknown[] = [];
  const monitor = {
    ...MONITOR,
    enabled: true,
    x: 1920,
    width: 2560,
    height: 1440,
    refresh: 75,
    rotation: 90,
    scale: 2,
  };
  serve({
    'GET /v1/seat/person': () => LOCAL,
    'GET /v1/seat/network': () => ({ ...NETWORK, cause: 'ok' }),
    'GET /v1/seat/locale': () => LOCALE,
    'GET /v1/seat/display': () => ({
      outputs: [PANEL, monitor],
      auto_rotate: 'auto',
      pending: null,
    }),
    'PUT /v1/seat/display': async (request) => {
      sent.push(await request.json());
    },
  });
  const user = show('/settings/display');
  const map = await screen.findByRole('group', { name: 'Display arrangement' });
  expect(within(map).getByRole('button', { name: 'Laptop panel', pressed: true })).toBeTruthy();
  within(map).getByRole('button', { name: 'Office monitor' }).focus();
  await user.keyboard('{Enter}');
  expect(screen.queryByLabelText('Automatic rotation')).toBeNull();
  expect(sent).toHaveLength(0);
  await user.selectOptions(screen.getByLabelText('Position next to Laptop panel'), 'left');
  await expect
    .poll(() => sent)
    .toMatchObject([
      {
        outputs: [
          { name: 'eDP-1', x: 720, y: 0 },
          { name: 'HDMI-A-1', x: 0, y: 0 },
        ],
      },
    ]);
});

test('a second screen is turned on beside the first and kept once confirmed', async () => {
  localStorage.clear();
  let pending: { expires_at: string } | null = null;
  const sent: unknown[] = [];
  serve({
    'GET /v1/seat/person': () => LOCAL,
    'GET /v1/seat/network': () => ({ ...NETWORK, cause: 'ok' }),
    'GET /v1/seat/locale': () => LOCALE,
    'GET /v1/seat/display': () => ({ outputs: [PANEL, MONITOR], auto_rotate: 'auto', pending }),
    'PUT /v1/seat/display': async (request) => {
      sent.push(await request.json());
      pending = { expires_at: new Date(Date.now() + 20_000).toISOString() };
    },
    'POST /v1/seat/display/confirm': () => {
      sent.push('confirmed');
      pending = null;
    },
  });
  const user = show('/settings/display');

  const monitor = await screen.findByRole('region', { name: 'Office monitor' });
  await user.click(within(monitor).getByRole('checkbox', { name: 'On' }));
  expect(await screen.findByText(/taken back in \d+ s/)).toBeTruthy();
  expect((screen.getByRole('button', { name: 'Laptop panel' }) as HTMLButtonElement).disabled).toBe(
    true,
  );
  await user.click(screen.getByRole('button', { name: 'Keep' }));
  await expect.poll(() => screen.queryByRole('button', { name: 'Keep' })).toBeNull();
  await expect
    .poll(() => sent)
    .toEqual([
      {
        outputs: [
          {
            name: 'HDMI-A-1',
            enabled: true,
            width: 2560,
            height: 1440,
            refresh: 59.95,
            x: 1920,
            y: 0,
            scale: 1,
            rotation: 0,
          },
        ],
      },
      'confirmed',
    ]);
});

test('the lock comes before sleep, and the files are reached only once allowed', async () => {
  localStorage.clear();
  const sent: unknown[] = [];
  serve({
    'GET /v1/seat/person': () => LOCAL,
    'GET /v1/seat/network': () => ({ ...NETWORK, cause: 'ok' }),
    'GET /v1/seat/locale': () => LOCALE,
    'GET /v1/seat/power': () => ({
      lock_after: 300,
      sleep_after: 900,
      lid: 'suspend',
      has_lid: true,
    }),
    'PUT /v1/seat/power': async (request) => void sent.push(await request.json()),
    'GET /v1/seat/files': () => ({
      home: '/home/ponistra',
      downloads: '',
      remote: false,
      volumes: [],
    }),
    'PUT /v1/seat/files/remote': async (request) => void sent.push(await request.json()),
  });
  const user = show('/settings/power');

  await user.selectOptions(await screen.findByLabelText('Lock the screen after'), '1800');
  await user.selectOptions(screen.getByLabelText('When the lid is closed'), 'lock');
  await user.click(screen.getByRole('link', { name: 'Files' }));
  await user.click(
    await screen.findByRole('checkbox', { name: "Ponistra may see this machine's files" }),
  );
  await expect
    .poll(() => sent)
    .toEqual([{ lock_after: 1800, sleep_after: 1800 }, { lid: 'lock' }, { allow: true }]);
});

test('a printer without IPP Everywhere is refused, and the screen speaks the machine language', async () => {
  localStorage.clear();
  serve({
    'GET /v1/seat/person': () => LOCAL,
    'GET /v1/seat/network': () => ({ ...NETWORK, cause: 'ok' }),
    'GET /v1/seat/locale': () => ({ ...LOCALE, language: 'hr' }),
    'GET /v1/seat/printers': () => ({ printers: [] }),
    'GET /v1/seat/printers/discovered': () => [],
    'POST /v1/seat/printers': () => Response.json({ error: 'not ipp everywhere' }, { status: 400 }),
  });
  const user = show('/settings/printers');

  await user.click(await screen.findByRole('button', { name: 'Dodaj pisač' }));
  expect(await screen.findByText('Na mreži nema novih pisača')).toBeTruthy();
  await user.type(screen.getByLabelText('Adresa pisača'), '192.0.2.40');
  await user.click(screen.getByRole('button', { name: 'Dodaj' }));
  expect(await screen.findByText(/ne podržava IPP Everywhere/)).toBeTruthy();
});

test('before sign-in Settings reaches the keyboard without granting access to the other pages', async () => {
  localStorage.clear();
  serve({
    'GET /v1/seat/appearance': () => ({ sign_in: 'bacina', desktop: 'coast' }),
    'GET /v1/seat/person': () => ({ mode: 'ponistra', person: null, guest: true }),
    'GET /v1/seat/network': () => ({ ...NETWORK, cause: 'ok' }),
    'GET /v1/seat/locale': () => LOCALE,
    'GET /v1/seat/bluetooth': () => ({
      ...BLUETOOTH,
      devices: [
        { ...BLUETOOTH.devices[0], name: 'Keyboard', icon: 'input-keyboard', passkey: '003157' },
      ],
    }),
  });
  const user = show('/settings/appearance');
  expect(screen.queryByLabelText('Password')).toBeNull();
  await user.click(await screen.findByRole('button', { name: 'Sign in' }));
  await user.type(await screen.findByLabelText('Password'), 'private');
  await user.click(screen.getByRole('button', { name: 'Settings' }));
  expect(await screen.findByRole('heading', { name: 'Bluetooth' })).toBeTruthy();
  expect(await screen.findByText('003157')).toBeTruthy();
  expect(screen.getByText('Pairing code')).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Updates' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Files' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Mouse and touchpad' })).toBeNull();
  await user.click(screen.getByRole('link', { name: 'Language and keyboard' }));
  expect(await screen.findByRole('heading', { name: 'Language and keyboard' })).toBeTruthy();
  await user.click(screen.getByRole('link', { name: 'Sign in' }));
  await user.click(await screen.findByRole('button', { name: 'Sign in' }));
  expect(((await screen.findByLabelText('Password')) as HTMLInputElement).value).toBe('');
  expect(screen.getByRole('button', { name: 'Guest' })).toBeTruthy();
});

test('a disconnected sign-in keeps addresses in Network and opens Settings there', async () => {
  localStorage.clear();
  serve({
    'GET /v1/seat/appearance': () => ({ sign_in: 'bacina', desktop: 'coast' }),
    'GET /v1/seat/person': () => ({ mode: 'ponistra', person: null }),
    'GET /v1/seat/network': () => NETWORK,
    'GET /v1/seat/locale': () => LOCALE,
    'GET /v1/seat/wifi': () => [],
  });
  const user = show();
  await screen.findByRole('heading', { name: 'Sign in' });
  expect(screen.queryByText(/enp1s0/)).toBeNull();
  expect(screen.queryByText(/ponistra.example.org/)).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Settings' }));
  expect(await screen.findByText(/enp1s0/)).toBeTruthy();
  expect(screen.getByText('ponistra.example.org')).toBeTruthy();
});

test('Guest opens without submitting or keeping personal credentials', async () => {
  localStorage.clear();
  const sent: unknown[] = [];
  serve({
    'GET /v1/seat/appearance': () => ({ sign_in: 'bacina', desktop: 'coast' }),
    'GET /v1/seat/person': () => ({ mode: 'ponistra', person: null, guest: true }),
    'GET /v1/seat/network': () => ({ ...NETWORK, cause: 'ok' }),
    'GET /v1/seat/locale': () => LOCALE,
    'GET /v1/seat/wifi': () => [],
    'POST /v1/seat/guest': async (request) => {
      sent.push(await request.json());
      return new Response(null, { status: 204 });
    },
  });
  const user = show();
  await user.click(await screen.findByRole('button', { name: 'Sign in' }));
  await user.type(await screen.findByLabelText('Email'), 'ana');
  await user.type(screen.getByLabelText('Password'), 'private');
  await user.click(screen.getByRole('button', { name: 'Guest' }));
  expect(sent).toEqual([{}]);
  expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('');
  expect((screen.getByLabelText('Password') as HTMLInputElement).value).toBe('');
});

test('a joined machine opens for a Ponistra password and its second factor', async () => {
  localStorage.clear();
  const sent: unknown[] = [];
  let person: typeof ANA | null = null;
  serve({
    'GET /v1/seat/appearance': () => ({ sign_in: 'bacina', desktop: 'coast' }),
    'GET /v1/seat/person': () => ({ mode: 'ponistra', person }),
    'GET /v1/seat/network': () => ({ ...NETWORK, cause: 'ok' }),
    'GET /v1/seat/locale': () => LOCALE,
    'GET /v1/seat/wifi': () => [],
    'POST /v1/seat/person': async (request) => {
      const body = await request.json();
      sent.push(body);
      if (body.password !== 'right one') {
        return Response.json({ error: 'wrong account or password' }, { status: 403 });
      }
      if (body.otp !== '123456') {
        return Response.json({ error: 'second factor', second_factor: true }, { status: 403 });
      }
      person = ANA;
      return { mode: 'ponistra', person };
    },
    'POST /v1/seat/lock': () => new Response(null, { status: 204 }),
    'DELETE /v1/seat/person': () => {
      person = null;
      return new Response(null, { status: 204 });
    },
  });
  const user = show();

  await user.click(await screen.findByRole('button', { name: 'Sign in' }));
  await user.type(await screen.findByLabelText('Email'), 'ana@example.com');
  expect(screen.queryByRole('button', { name: 'Guest' })).toBeNull();
  await user.type(screen.getByLabelText('Password'), 'wrong one');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByText('Wrong email or password.')).toBeTruthy();
  expect(screen.queryByLabelText('Code from the authenticator app')).toBeNull();

  await user.clear(screen.getByLabelText('Password'));
  await user.type(screen.getByLabelText('Password'), 'right one');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  const code = await screen.findByLabelText('Code from the authenticator app');
  expect(screen.queryByRole('alert')).toBeNull();
  await user.type(code, '000000');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByText('The code is not correct.')).toBeTruthy();
  await user.clear(code);
  await user.type(code, '123456');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));

  await user.click(await screen.findByRole('link', { name: 'Ana Horvat' }));
  expect(await screen.findByRole('heading', { name: 'Ana Horvat' })).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Lock' }));
  await user.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy();
  expect(sent.at(-1)).toEqual({ account: 'ana@example.com', password: 'right one', otp: '123456' });
});

test('a passkey-only second step keeps the secret off screen and redeems it on the workstation', async () => {
  localStorage.clear();
  const url = 'https://ponistra.example.org/seat/abcdefghjkmn';
  let person: typeof ANA | null = null;
  let confirmed = false;
  serve({
    'GET /v1/seat/appearance': () => ({ sign_in: 'bacina', desktop: 'coast' }),
    'GET /v1/seat/person': () => ({ mode: 'ponistra', person }),
    'GET /v1/seat/network': () => ({ ...NETWORK, cause: 'ok' }),
    'GET /v1/seat/locale': () => LOCALE,
    'GET /v1/seat/wifi': () => [],
    'POST /v1/seat/person': async (request) => {
      const body = await request.json();
      const challenge = { second_factor: true, passkey: { url, secret: 'private' }, otp: false };
      if (!body.approval) return Response.json(challenge, { status: 403 });
      expect(body).toEqual({ account: 'ana@example.com', password: 'right', approval: 'private' });
      if (!confirmed)
        return Response.json({ second_factor: true, approval_status: 'pending' }, { status: 403 });
      person = ANA;
      return { mode: 'ponistra', person };
    },
  });
  const user = show();
  const submit = () => user.click(screen.getByRole('button', { name: 'Sign in' }));
  await user.click(await screen.findByRole('button', { name: 'Sign in' }));
  await user.type(await screen.findByLabelText('Email'), 'ana@example.com');
  await user.type(screen.getByLabelText('Password'), 'right');
  await submit();
  expect(await screen.findByText(url)).toBeTruthy();
  expect(screen.getByRole('img', { name: 'Sign in with Ponistra' })).toBeTruthy();
  expect(document.body.innerHTML).not.toContain('private');
  expect(screen.queryByLabelText('Code from the authenticator app')).toBeNull();
  await submit();
  expect(await screen.findByText('Waiting for passkey confirmation.')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.queryByText(url)).toBeNull();
  await user.type(screen.getByLabelText('Password'), 'right');
  await submit();
  expect(await screen.findByText(url)).toBeTruthy();
  confirmed = true;
  await submit();
  expect(await screen.findByRole('link', { name: 'Ana Horvat' })).toBeTruthy();
});

test('sound devices of one card go by their port alone', async () => {
  localStorage.clear();
  const mutes: unknown[] = [];
  const card = 'Ice Lake-LP Smart Sound Technology Audio Controller';
  const device = (id: number, port: string, chosen = false) => ({
    id,
    name: `alsa.${id}`,
    description: `${card} ${port}`,
    default: chosen,
    volume: 0.5,
    muted: false,
  });
  serve({
    'GET /v1/seat/person': () => LOCAL,
    'GET /v1/seat/network': () => ({ ...NETWORK, cause: 'ok' }),
    'GET /v1/seat/locale': () => LOCALE,
    'POST /v1/seat/audio/volume': async (r) => {
      mutes.push(await r.json());
    },
    'GET /v1/seat/audio': () => ({
      outputs: [device(1, 'Speaker', true), device(2, 'HDMI / DisplayPort 3 Output')],
      inputs: [device(3, 'Stereo Microphone', true), device(4, 'Digital Microphone')],
    }),
  });
  const user = show('/settings/sound');
  for (const port of ['Speaker', 'HDMI / DisplayPort 3', 'Stereo Microphone', 'Digital Microphone'])
    expect(await screen.findByRole('radio', { name: port })).toBeTruthy();
  expect(screen.queryByText(new RegExp(card))).toBeNull();
  await user.click(screen.getAllByRole('button', { name: 'Mute microphone' })[0]);
  await expect.poll(() => mutes).toEqual([{ id: 3, muted: true }]);
});

test('Appearance saves each screen separately, including matching wallpapers', async () => {
  localStorage.clear();
  let selected = { sign_in: 'bacina', desktop: 'coast' };
  const sent: unknown[] = [];
  serve({
    'GET /v1/seat/person': () => ({ mode: 'ponistra', person: ANA }),
    'GET /v1/seat/network': () => ({ ...NETWORK, cause: 'ok' }),
    'GET /v1/seat/locale': () => LOCALE,
    'GET /v1/seat/appearance': () => selected,
    'PUT /v1/seat/appearance': async (request) => {
      const change = await request.json();
      sent.push(change);
      selected = { ...selected, ...change };
      return new Response(null, { status: 204 });
    },
  });
  const user = show('/settings/appearance');
  const login = within(await screen.findByRole('group', { name: 'Sign-in screen' }));
  const desktop = within(screen.getByRole('group', { name: 'Desktop' }));
  const coast = { name: 'Kamen i more' };
  const lakes = { name: 'Baćinska jezera' };
  expect(login.getByRole('radio', { ...lakes, checked: true })).toBeTruthy();
  await user.click(login.getByRole('radio', coast));
  expect(await login.findByRole('radio', { ...coast, checked: true })).toBeTruthy();
  expect(desktop.getByRole('radio', { ...coast, checked: true })).toBeTruthy();
  await user.click(desktop.getByRole('radio', lakes));
  expect(await desktop.findByRole('radio', { ...lakes, checked: true })).toBeTruthy();
  expect(sent).toEqual([{ sign_in: 'coast' }, { desktop: 'bacina' }]);
});

const INPUT = {
  mouse_speed: 50,
  pad_speed: 45,
  has_touchpad: true,
  mouse_natural: false,
  pad_natural: true,
  left_handed: false,
  tap: true,
  pause_typing: true,
  repeat_delay: 600,
  repeat_rate: 25,
};
function inputPage(page: string, touchpad = true) {
  localStorage.clear();
  const updates: unknown[] = [];
  const input = { ...INPUT, has_touchpad: touchpad };
  serve({
    'GET /v1/seat/person': () => LOCAL,
    'GET /v1/seat/network': () => ({ ...NETWORK, cause: 'ok' }),
    'GET /v1/seat/locale': () => LOCALE,
    'GET /v1/seat/input': () => input,
    'PUT /v1/seat/input': async (r) => {
      const body = await r.json();
      updates.push(body);
      Object.assign(input, body);
    },
  });
  return { user: show('/settings/' + page), updates };
}
test('mouse and touchpad edits only change the selected setting', async () => {
  const { user, updates } = inputPage('mouse');
  const speed = await screen.findByRole('slider', { name: 'Mouse speed' });
  fireEvent.pointerDown(speed);
  fireEvent.change(speed, { target: { value: '53' } });
  expect(updates).toEqual([]);
  fireEvent.change(speed, { target: { value: '51' } });
  fireEvent.pointerUp(speed);
  await expect.poll(() => updates).toEqual([{ mouse_speed: 51 }]);
  await user.click(await screen.findByLabelText('Tap to click'));
  await expect.poll(() => updates).toEqual([{ mouse_speed: 51 }, { tap: false }]);
});
test('a machine without a touchpad only offers mouse controls', async () => {
  inputPage('mouse', false);
  expect(await screen.findByRole('slider', { name: 'Mouse speed' })).toBeTruthy();
  expect(screen.queryByLabelText('Tap to click')).toBeNull();
});
test('the keyboard test stays local and only the repeat delay is saved', async () => {
  const { user, updates } = inputPage('keyboard');
  await user.type(await screen.findByLabelText('Test the keyboard'), 'žćč');
  fireEvent.change(screen.getByRole('slider', { name: 'Repeat delay' }), {
    target: { value: '550' },
  });
  await expect.poll(() => updates).toEqual([{ repeat_delay: 550 }]);
});
test('the selected Bluetooth adapter owns the paired and nearby lists', async () => {
  localStorage.clear();
  serve({
    'GET /v1/seat/person': () => LOCAL,
    'GET /v1/seat/network': () => ({ ...NETWORK, cause: 'ok' }),
    'GET /v1/seat/locale': () => LOCALE,
    'GET /v1/seat/bluetooth': () => ({
      adapters: [
        ...BLUETOOTH.adapters,
        { ...BLUETOOTH.adapters[0], id: 'hci1', address: '00:11:22:33:44:56' },
      ],
      devices: [
        ...BLUETOOTH.devices,
        { ...BLUETOOTH.devices[0], adapter: 'hci1', id: 'd2', name: 'Piano', paired: true },
      ],
    }),
  });
  const user = show('/settings/bluetooth');
  expect(await screen.findByText('Nearby')).toBeTruthy();
  expect(screen.queryByText('Piano')).toBeNull();
  await user.selectOptions(screen.getByLabelText('Bluetooth adapter'), 'hci1');
  expect(await screen.findByText('My devices')).toBeTruthy();
  expect(screen.getByText('Piano')).toBeTruthy();
  expect(screen.queryByText('Headset')).toBeNull();
});

test('personal taskbar orders, removes and restores shortcuts only for the current profile', async () => {
  localStorage.clear();
  let bar = {
    version: 5,
    profile: ANA.profile,
    personal: false,
    apps: [
      { id: 'p', name: 'Ponistra', kind: 'ponistra-path', target: '/', fixed: true },
      { id: '@browser', name: 'Browser', kind: 'browser', target: '' },
    ],
    available: [{ id: '@links', name: 'Links', kind: 'ponistra-path', target: '/links' }],
  };
  const changes: unknown[] = [];
  serve({
    'GET /v1/seat/person': () => ({ mode: 'ponistra', person: ANA }),
    'GET /v1/seat/network': () => NETWORK,
    'GET /v1/seat/locale': () => LOCALE,
    'GET /v1/seat/taskbar': () => bar,
    'PUT /v1/seat/taskbar/pins': async (req) => {
      const change = await req.json();
      changes.push(change);
      if (change.order)
        bar = { ...bar, personal: true, version: 6, apps: bar.apps.slice().reverse() };
      if (change.toggle)
        bar = {
          ...bar,
          version: 7,
          apps: bar.apps.slice(1),
          available: [...bar.available, bar.apps[0]],
        };
      return {};
    },
  });
  const user = show('/settings/taskbar');
  expect(
    await screen.findByRole('button', { name: 'Unpin from taskbar: Ponistra' }),
  ).toHaveProperty('disabled', true);
  await user.click(await screen.findByRole('button', { name: 'Move up: Browser' }));
  await user.click(await screen.findByRole('button', { name: 'Unpin from taskbar: Browser' }));
  await screen.findByRole('button', { name: 'Pin to taskbar: Browser' });
  await user.click(screen.getByRole('button', { name: 'Restore defaults' }));
  expect(changes).toEqual([
    { version: 5, order: ['@browser', 'p'] },
    { version: 6, toggle: '@browser' },
    { version: 7, reset: true },
  ]);
});
