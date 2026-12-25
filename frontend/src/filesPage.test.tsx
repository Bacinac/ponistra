// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { segment } from './address';
import { open, serve } from './testing';

const NAS = '5d2f0c4e-1a7b-4c3d-9e8f-0a1b2c3d4e5f';
const FAR = '7e6d5c4b-3a29-4180-9f7e-6d5c4b3a2918';
const OWNER = { id: 1, name: 'Ivo Ivić' };

const location = (id: string, name: string, kind: string, address: string) => ({
  id,
  name,
  kind,
  address,
  host: address.replace(/^\\\\/, '').split(/[\\:]/)[0],
  role: 'own',
  owner: OWNER,
  tunnel: null,
});

const FOLDERS: Record<string, { name: string; kind: string }[]> = {
  '': [
    { name: 'Ponude', kind: 'folder' },
    { name: '.skriveno', kind: 'folder' },
    { name: 'popis.txt', kind: 'file' },
  ],
  Ponude: [{ name: '2026', kind: 'folder' }],
  'Ponude/2026': [],
};

test('A location on no known device stands in the column of Files under the server it names, its folders read as a branch opens', async () => {
  const asked: string[] = [];
  serve({
    'GET /api/files/bookmarks': () => ({ bookmarks: [] }),
    'GET /api/files/transfers': () => ({ transfers: [] }),
    'GET /api/locations': () => ({
      locations: [
        location(NAS, 'Arhiva', 'smb', '\\\\nas\\arhiva'),
        location(FAR, 'Poslužitelj', 'sftp', 'far:files'),
      ],
      adds: true,
      tunnels: [],
    }),
    'GET /api/locations/offers': () => ({ devices: [] }),
    'GET /api/locations/:id/files': (request, { id }) => {
      const path = new URL(request.url).searchParams.get('path') ?? '';
      asked.push(`${id === NAS ? 'nas' : 'far'}:${path}`);
      if (id === FAR) return Response.json({ error: 'location_unreachable' }, { status: 409 });
      const entries = (FOLDERS[path] ?? []).map((entry) => ({
        ...entry,
        size: entry.kind === 'file' ? 3 : null,
        modified: null,
      }));
      return { path, entries };
    },
  });
  const { user, router, settled } = open('/files');
  await settled();
  const tree = () => screen.getByRole('navigation', { name: 'Mape' });
  const link = (name: string) => within(tree()).getByRole('link', { name });
  expect(within(tree()).queryByRole('link', { name: 'Mreža' })).toBeNull();
  await user.click(await within(tree()).findByRole('link', { name: 'nas' }));
  await within(tree()).findByRole('link', { name: 'Arhiva' });
  expect(within(tree()).queryByRole('link', { name: 'Poslužitelj' })).toBeNull();
  await user.click(link('far'));
  expect(await within(tree()).findByRole('link', { name: 'Poslužitelj' })).toBeTruthy();
  expect(asked).toEqual([]);

  await user.click(link('Arhiva'));
  await settled();
  expect(link('Ponude')).toBeTruthy();
  expect(within(tree()).queryByRole('link', { name: '.skriveno' })).toBeNull();
  expect(within(tree()).queryByRole('link', { name: 'popis.txt' })).toBeNull();
  await user.click(within(tree()).getByRole('link', { name: 'Ponude' }));
  await waitFor(() =>
    expect(`${router.state.location.pathname}${router.state.location.search}`).toBe(
      `/files/${encodeURIComponent(`location:${NAS}`)}?path=Ponude`,
    ),
  );
  await settled();
  expect(within(tree()).getByRole('link', { name: 'Ponude' }).getAttribute('aria-current')).toBe(
    'page',
  );
  expect(within(tree()).getByRole('link', { name: '2026' })).toBeTruthy();
  await user.click(link('2026'));
  await settled();
  expect(link('2026').getAttribute('aria-expanded')).toBeNull();

  await user.click(link('Poslužitelj'));
  await settled();
  expect(await within(tree()).findByText('Poslužitelj nije dostupan.')).toBeTruthy();
  expect(within(tree()).getByRole('link', { name: 'Ponude' })).toBeTruthy();

  await user.click(link('nas'));
  expect(within(tree()).queryByRole('link', { name: 'Arhiva' })).toBeNull();
});

const URED = '0b9a8c7d-6e5f-4a3b-8c2d-1e0f9a8b7c6d';
const DEVICE = {
  site: { id: 1, name: 'Mlaka' },
  mac: 'aa:bb:cc:dd:ee:01',
  name: 'nas',
  title: 'NAS',
};
const KUCA = '1c2b3a49-5867-4f0e-9d1c-2b3a49586710';

test('Each machine managed stands in the column of Files with its guests, their files over its link', async () => {
  const asked: string[] = [];
  serve({
    'GET /api/guests': () => ({
      computers: [
        {
          id: URED,
          name: 'ured',
          guests: [
            { name: 'baza', kind: 'vm', status: 'Running', locations: [] },
            { name: 'web', kind: 'lxc', status: 'Stopped', locations: [] },
          ],
          locations: [],
        },
        { id: KUCA, name: 'kuca', guests: [], locations: [], error: 'guest_offline' },
      ],
    }),
    'GET /api/guests/:computer/:guest/files': (request, { computer, guest }) => {
      const path = new URL(request.url).searchParams.get('path') ?? '';
      asked.push(`${computer === URED ? 'ured' : 'kuca'}/${guest}:${path}`);
      const entries = path ? [] : [{ name: 'etc', kind: 'folder', size: null, modified: null }];
      return { path, entries };
    },
    'GET /api/containers/guests/:computer/:guest/stack': () =>
      Response.json({ error: 'docker_missing' }, { status: 404 }),
  });
  const { user, router, settled } = open('/files');
  await settled();
  let tree = screen.getByRole('navigation', { name: 'Mape' });
  const link = (name: string) => within(tree).getByRole('link', { name });
  expect(within(tree).queryByRole('link', { name: 'Računala' })).toBeNull();
  await user.click(await within(tree).findByRole('link', { name: 'kuca' }));
  expect(await within(tree).findByText('Računalo gosta nije na vezi.')).toBeTruthy();
  await user.click(link('ured'));
  await user.click(await within(tree).findByRole('link', { name: 'web' }));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe(
      `/files/${encodeURIComponent(`computer:${URED}/web`)}`,
    ),
  );
  await settled();
  tree = screen.getByRole('navigation', { name: 'Mape' });
  expect(await within(tree).findByRole('link', { name: 'etc' })).toBeTruthy();
  expect(asked).toContain('ured/web:');
});

test('A location and the workspace stand under the guest they lie on, another under the site device it lies on beside what the device offers, in the column and with no folder open', async () => {
  serve({
    'GET /api/locations': () => ({
      locations: [
        location(NAS, 'Arhiva', 'smb', '\\\\nas\\arhiva'),
        location(FAR, 'Projekti', 'sftp', 'projects:/mnt/docker'),
      ],
      adds: true,
      tunnels: [],
    }),
    'GET /api/guests': () => ({
      computers: [
        {
          id: URED,
          name: 'ured',
          guests: [
            { name: 'projects', kind: 'lxc', status: 'Running', locations: [FAR], workspace: true },
          ],
          locations: [],
        },
      ],
      devices: [{ ...DEVICE, locations: [NAS] }],
    }),
    'GET /api/locations/offers': () => ({
      devices: [{ ...DEVICE, address: '192.168.1.9', kinds: ['sftp'] }],
    }),
    'GET /api/workspace/projects': () => ({ projects: [{ name: 'Ponistra', path: 'ponistra' }] }),
    'GET /api/guests/:computer/:guest/files': () => ({
      path: '',
      entries: [{ name: 'etc', kind: 'folder', size: null, modified: null }],
    }),
    'GET /api/containers/guests/:computer/:guest/stack': () =>
      Response.json({ error: 'docker_missing' }, { status: 404 }),
  });
  const { user, settled } = open('/files', { workspace: true });
  await settled();
  const overview = await screen.findByRole('heading', { name: 'ured' });
  const listed = within(overview.closest('section')!)
    .getAllByRole('link')
    .map((each) => each.textContent);
  expect(listed).toEqual(['projects', 'Projekti', 'Ponistra']);
  const site = within(screen.getByRole('heading', { name: 'Mlaka' }).closest('section')!);
  expect(site.getByText('NAS')).toBeTruthy();
  expect(site.getAllByRole('link').map((each) => each.textContent)).toEqual([
    'Arhiva',
    'SSH poslužitelj (SFTP)',
  ]);
  let tree = screen.getByRole('navigation', { name: 'Mape' });
  expect(within(tree).queryByRole('link', { name: 'Radni prostor' })).toBeNull();
  await user.click(await within(tree).findByRole('link', { name: 'ured' }));
  await user.click(await within(tree).findByRole('link', { name: 'projects' }));
  await settled();
  tree = screen.getByRole('navigation', { name: 'Mape' });
  await within(tree).findByRole('link', { name: 'etc' });
  const under = within(tree)
    .getAllByRole('link')
    .map((each) => each.textContent);
  expect(under.slice(under.indexOf('projects'), under.indexOf('projects') + 4)).toEqual([
    'projects',
    'Projekti',
    'Ponistra',
    'etc',
  ]);
  await user.click(within(tree).getByRole('link', { name: 'Mlaka' }));
  await user.click(await within(tree).findByRole('link', { name: 'NAS' }));
  expect(await within(tree).findByRole('link', { name: 'Arhiva' })).toBeTruthy();
  await user.click(within(tree).getByRole('link', { name: 'SSH poslužitelj (SFTP)' }));
  const dialog = await screen.findByRole('dialog', { name: 'Dodaj vezu NAS' });
  expect(within(dialog).getByLabelText('Naziv')).toHaveProperty('value', 'NAS');
  expect(within(dialog).queryByLabelText('Poslužitelj')).toBeNull();
  expect(within(dialog).getByLabelText('Korisničko ime')).toBeTruthy();
});

test('A Docker guest in Files: its folder shows the stack and leads to its host, with no key', async () => {
  const asked: string[] = [];
  serve({
    'GET /api/guests': () => ({
      computers: [
        {
          id: URED,
          name: 'ured',
          guests: [{ name: 'dok', kind: 'lxc', status: 'Running', locations: [] }],
          locations: [],
        },
      ],
    }),
    'GET /api/guests/:computer/:guest/files': (request) => ({
      path: new URL(request.url).searchParams.get('path') ?? '',
      entries: [{ name: 'compose.yaml', kind: 'file', size: 40, modified: null }],
    }),
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/containers/guests/:computer/:guest': () =>
      Response.json({ error: 'computer_offline' }, { status: 503 }),
    'GET /api/containers/guests/:computer/:guest/containers': () =>
      Response.json({ error: 'computer_offline' }, { status: 503 }),
    'GET /api/containers/guests/:computer/:guest/stack': (request, { computer, guest }) => {
      asked.push(`${computer}/${guest}:${new URL(request.url).searchParams.get('path')}`);
      return {
        file: 'compose.yaml',
        containers: [
          {
            id: 'c1',
            name: 'dok-app-1',
            service: 'app',
            image: 'nginx',
            state: 'running',
            status: 'Up 2 minutes',
            failed: false,
            ports: [],
          },
        ],
        said: [],
        changed: false,
      };
    },
  });
  const { user, router, settled } = open(`/files/${encodeURIComponent(`computer:${URED}/dok`)}`);
  await settled();
  const stack = await screen.findByRole('region', { name: 'Stog' });
  expect(await within(stack).findByText('app')).toBeTruthy();
  expect(within(stack).getByRole('img', { name: /radi/ })).toBeTruthy();
  expect(asked).toEqual([`${URED}/dok:`]);
  await user.click(within(stack).getAllByRole('button', { name: 'Radnje' })[0]);
  await user.click(await screen.findByRole('menuitem', { name: 'Domaćin' }));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe(`/computers/containers/${URED}/dok`),
  );
  await settled();
});

test('A single guest tab shows its name once, with the host and new tab actions', async () => {
  serve({
    'GET /api/guests': () => ({
      computers: [
        {
          id: URED,
          name: 'ured',
          guests: [{ name: 'dok', kind: 'lxc', status: 'Running', locations: [] }],
          locations: [],
        },
      ],
    }),
    'GET /api/guests/:computer/:guest/files': () => ({ path: '', entries: [] }),
    'GET /api/containers/guests/:computer/:guest/stack': () => ({ file: null }),
    'GET /api/containers/guests/:computer/:guest': () => ({}),
  });
  const { user, settled } = open(`/files/${encodeURIComponent(`computer:${URED}/dok`)}`);
  await settled();
  const main = within(screen.getByRole('main'));
  await main.findByRole('link', { name: 'Domaćin' });
  expect(main.getAllByText('dok')).toHaveLength(1);
  const tabs = () => main.queryByRole('group', { name: 'Kartice' });
  expect(tabs()).toBeNull();
  await user.click(main.getByRole('button', { name: 'Nova kartica' }));
  const close = within(tabs()!).getAllByRole('button', { name: 'Zatvori karticu' });
  expect(close).toHaveLength(2);
  await user.click(close[1]);
  expect(tabs()).toBeNull();
  expect(main.getAllByText('dok')).toHaveLength(1);
});

test('A guest without Docker in Files: its folder with a compose file shows no stack and no host', async () => {
  const asked: string[] = [];
  serve({
    'GET /api/guests': () => ({
      computers: [
        {
          id: URED,
          name: 'ured',
          guests: [{ name: 'web', kind: 'lxc', status: 'Running', locations: [] }],
          locations: [],
        },
      ],
    }),
    'GET /api/guests/:computer/:guest/files': () => ({
      path: '',
      entries: [{ name: 'compose.yaml', kind: 'file', size: 40, modified: null }],
    }),
    'GET /api/containers/guests/:computer/:guest/stack': () => {
      asked.push('stack');
      return Response.json({ error: 'docker_missing' }, { status: 404 });
    },
  });
  const { settled } = open(`/files/${encodeURIComponent(`computer:${URED}/web`)}`);
  await waitFor(() => expect(asked).toEqual(['stack']));
  await settled();
  expect(screen.queryByRole('region', { name: 'Stog' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Domaćin' })).toBeNull();
});

const STOL = '2d3c4b5a-6978-4a1b-8c2d-3e4f5a6b7c8d';

test('This computer in the column of Files: its home, downloads and stick, the stick ejected', async () => {
  const asked: string[] = [];
  let places = [
    { place: 'home', kind: 'home' },
    { place: 'downloads', kind: 'downloads' },
    { place: 'usb-sdb1', kind: 'usb', label: 'STICK', size: 8e9, mounted: true },
  ];
  serve({
    'GET /api/seats': () => ({ computers: [{ id: STOL, name: 'stol', places }] }),
    'GET /api/seats/:computer/:place/files': (request, { place }) => {
      asked.push(`${place}:${new URL(request.url).searchParams.get('path') ?? ''}`);
      return { path: '', entries: [{ name: 'Slike', kind: 'folder', size: null, modified: null }] };
    },
    'POST /api/seats/:computer/:place/eject': (_, { place }) => {
      asked.push(`eject ${place}`);
      places = places.slice(0, 2);
      return new Response(null, { status: 204 });
    },
  });
  const { user, router, settled } = open('/files');
  await settled();
  const tree = () => screen.getByRole('navigation', { name: 'Mape' });
  const link = (name: string) => within(tree()).getByRole('link', { name });
  await user.click(link('Ovo računalo'));
  expect(await within(tree()).findByRole('link', { name: 'Kućna mapa' })).toBeTruthy();
  expect(within(tree()).getByRole('link', { name: 'Preuzimanja' })).toBeTruthy();
  await user.click(within(tree()).getByRole('link', { name: 'STICK' }));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe(
      `/files/${encodeURIComponent(`seat:${STOL}/usb-sdb1`)}`,
    ),
  );
  await user.click(await screen.findByRole('button', { name: 'Izbaci' }));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe(
      `/files/${encodeURIComponent(`seat:${STOL}/home`)}`,
    ),
  );
  await waitFor(() => expect(asked).toContain('home:'));
  await settled();
  expect(within(tree()).queryByRole('link', { name: 'STICK' })).toBeNull();
  expect(asked.slice(0, 2)).toEqual(['usb-sdb1:', 'eject usb-sdb1']);
});

test('This computer whose person has not allowed Ponistra its files says what to turn on', async () => {
  serve({
    'GET /api/seats': () => ({
      computers: [{ id: STOL, name: 'stol', places: [], error: 'seat_files_off' }],
    }),
  });
  const { user, settled } = open('/files');
  await settled();
  const tree = screen.getByRole('navigation', { name: 'Mape' });
  await user.click(within(tree).getByRole('link', { name: 'Ovo računalo' }));
  expect(
    await within(tree).findByText(
      'Na samom računalu uključite „Ponistra smije vidjeti datoteke ovog računala”.',
    ),
  ).toBeTruthy();
});

test('the address of a folder of my documents names each folder on the way once', async () => {
  const folder = (id: string, title: string) => ({ id, kind: 'folder', title });
  const path = [
    folder('6b1f3c2d-4e5a-4b7c-8d9e-0f1a2b3c4d5e', 'Projekti'),
    folder('7c2a4d3e-5f6b-4c8d-9eaf-1a2b3c4d5e6f', 'Most'),
  ];
  const place = { path, root: 'mine', role: 'own', confined: false };
  serve({
    'GET /api/nodes/:id': () => ({ node: path[1], ...place, room: null, tabs: [], pdf: null }),
    'GET /api/nodes': () => ({ folder: path[1], ...place, children: [] }),
  });
  const { settled } = open(`/f/${segment('Most', path[1].id)}`);
  const address = await screen.findByRole('navigation', { name: 'Adresa' });
  await within(address).findByRole('button', { name: 'Projekti' });
  await settled();
  expect(within(address).getAllByText('Most')).toHaveLength(1);
});

test('a folder already among the bookmarks is not offered to them again', async () => {
  const home = `seat:${STOL}/home`;
  serve({
    'GET /api/seats': () => ({
      computers: [{ id: STOL, name: 'stol', places: [{ place: 'home', kind: 'home' }] }],
    }),
    'GET /api/seats/:computer/:place/files': () => ({
      path: '',
      entries: ['Slike', 'Glazba'].map((name) => ({
        name,
        kind: 'folder',
        size: null,
        modified: null,
      })),
    }),
    'GET /api/files/bookmarks': () => ({
      bookmarks: [{ id: 1, source: home, path: 'Slike', name: 'Slike' }],
      full: false,
    }),
  });
  const { user } = open(`/files/${encodeURIComponent(home)}`);
  for (const [name, held] of [
    ['Slike', 'true'],
    ['Glazba', null],
  ] as const) {
    fireEvent.contextMenu((await screen.findAllByText(name)).at(-1)!);
    expect((await screen.findByRole('menuitem', { name: 'Dodaj u oznake' })).ariaDisabled).toBe(
      held,
    );
    await user.keyboard('{Escape}');
  }
});

test('the Files window keeps its navigation through folders and back', async () => {
  serve({
    'GET /api/search': () => ({
      filters: [],
      documents: [],
      mail: [],
      conversations: [],
      events: [],
      tasks: [],
      people: [],
      versions: [],
      help: [{ id: 'files/archive', title: 'Arhiviranje', summary: '' }],
    }),
    'GET /api/files/bookmarks': () => ({ bookmarks: [] }),
    'GET /api/files/transfers': () => ({ transfers: [] }),
    'GET /api/locations': () => ({
      locations: [location(NAS, 'Arhiva', 'smb', '\\\\nas\\arhiva')],
      adds: false,
      tunnels: [],
    }),
    'GET /api/locations/offers': () => ({ devices: [] }),
    'GET /api/locations/:id/files': (request) => {
      const path = new URL(request.url).searchParams.get('path') ?? '';
      return {
        path,
        entries: (FOLDERS[path] ?? []).map((entry) => ({ ...entry, size: null, modified: null })),
      };
    },
  });
  const { user, router, settled } = open('/files?ponistraDesktop=files');
  await settled();
  expect(screen.queryByRole('navigation', { name: 'Moduli' })).toBeNull();
  const main = within(screen.getByRole('main'));
  const search = screen.getByRole('combobox', { name: 'Pretraži' });
  await user.type(search, 'arh');
  expect(main.queryByRole('link', { name: 'Moji dokumenti' })).toBeNull();
  await screen.findByText('Arhiviranje');
  await user.keyboard('{Escape}');
  main.getByRole('link', { name: 'Moji dokumenti' });
  expect(screen.queryByText('Arhiviranje')).toBeNull();
  await user.click(await main.findByRole('link', { name: 'Arhiva' }));
  await settled();
  const root = router.state.location.pathname;
  await user.click(
    await within(screen.getByRole('navigation', { name: 'Mape' })).findByRole('link', {
      name: 'Ponude',
    }),
  );
  await waitFor(() => expect(router.state.location.search).toContain('Ponude'));
  expect(screen.queryByRole('navigation', { name: 'Moduli' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Natrag' }));
  await waitFor(() => expect(router.state.location.search).toBe(''));
  expect(router.state.location.pathname).toBe(root);
});
