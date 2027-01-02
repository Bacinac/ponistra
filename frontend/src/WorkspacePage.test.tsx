// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import Markdown from 'react-markdown';
import { beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import { open, serve } from './testing';

vi.mock('react-markdown', { spy: true });

vi.mock('./Terminal', () => ({
  TerminalPanel: ({ name }: { name: string }) => <p>{`Terminal: ${name}`}</p>,
}));

const MEMBER = {
  name: null,
  hosted: false,
  waitingFor: null,
  at: null,
  task: null,
  context: null,
  changes: null,
  heard: null,
  done: null,
};

const ROUND = {
  id: 'alpha-20261111-1428',
  created: '2026-11-11T13:28:00Z',
  started: null,
  auto: true,
  asked: null,
  when: null,
  paused: [],
  done: null,
  coordinator: {
    ...MEMBER,
    id: 'lead',
    name: 'alpha-45',
    title: 'Plan kruga',
    state: 'idle',
    at: '2026-11-11T13:30:00Z',
  },
  chats: [
    {
      ...MEMBER,
      id: 'one',
      name: 'alpha-de',
      title: 'Kod → Krugovi',
      state: 'working',
      context: 312_400,
      changes: { files: 3, added: 309, removed: 12 },
    },
    {
      ...MEMBER,
      id: 'two',
      name: 'alpha-fd',
      title: 'Grupe u panelu',
      state: 'waiting',
      waitingFor: 'input needed',
    },
    {
      ...MEMBER,
      id: null,
      title: '**Pomoćnici e2e.** Krug alpha-20261111-1428.',
      task: '**Pomoćnici e2e.** Krug alpha-20261111-1428.\nPodručje: e2e/tests/helpers.',
      state: 'new',
    },
  ],
};

const CHAT = {
  context: null,
  changes: null,
  state: 'idle',
  hosted: false,
  waitingFor: null,
  coordinator: null,
  done: null,
  kept: false,
};

const GATE = {
  checked: { tree: 'b'.repeat(40), at: '2026-11-11T15:25:00Z' },
  pushed: { commit: 'c'.repeat(40), tree: 'b'.repeat(40), at: '2026-11-11T15:29:00Z' },
  night: {
    tree: 'a'.repeat(40),
    outcome: 'failed',
    at: '2026-11-11T02:56:00Z',
    pushed: false,
    failed: 3,
  },
};

const IDLE = { sessions: 4, working: [], scripts: [], pending: null };

const PROJECTS = {
  projects: [
    { name: null, path: '/work', gate: null, plan: null, chats: [], rounds: [] },
    {
      name: 'alpha',
      path: '/work/alpha',
      gate: GATE,
      plan: { title: 'Plan Alpha', path: '/p/plan' },
      chats: [
        {
          ...CHAT,
          id: 'free',
          title: 'Popravak izvoza',
          at: '2026-11-08T10:00:00Z',
          open: false,
          state: 'closed',
          context: 81_000,
        },
        { ...CHAT, id: 'busy', title: 'Nova tablica', at: '2026-11-08T09:00:00Z', open: true },
      ],
      rounds: [ROUND],
    },
  ],
  restart: IDLE,
};

const OWNER = { workspace: true };

const AT = '2026-11-11T13:31:00Z';

beforeEach(() => sessionStorage.clear());

const SAID = [
  { role: 'user', text: 'nastavi: tablice', at: AT },
  { role: 'assistant', text: 'Dijelim krug na dva chata.', at: AT },
  { role: 'tool', text: 'Bash git status', at: AT },
  { role: 'tool', text: 'Read docs/SCOPE.md', at: AT },
  { role: 'assistant', text: 'Krug je otvoren.', at: AT },
];

const COMMAND = {
  folder: null,
  round: null,
  session: null,
  text: null,
  images: 0,
  auto: false,
  error: null,
  created_at: AT,
  changed_at: AT,
};

type Asked = Record<string, unknown>;

const GENERAL_SCOPE = {
  key: 'general',
  kind: 'general',
  title: '',
  folder: '',
  published: false,
  records: 0,
};

function served(more: Parameters<typeof serve>[0] = {}) {
  serve({
    'GET /api/workspace/projects': () => PROJECTS,
    'GET /api/workspace/commands': () => ({ commands: [] }),
    'GET /api/memory/waiting': () => ({ count: 0 }),
    'GET /api/memory/scopes': () => ({ scopes: [GENERAL_SCOPE] }),
    'GET /api/memory/records': () => ({ records: [] }),
    'POST /api/workspace/commands': async (request) => ({
      ...COMMAND,
      ...((await request.json()) as Asked),
      id: 1,
      state: 'done',
    }),
    'GET /api/workspace/chats/:session': (_request, { session }) => ({
      id: session,
      title: null,
      state: 'idle',
      waitingFor: null,
      said: session === 'lead' ? SAID : [],
    }),
    ...more,
  });
  const opened = vi.fn((): Window | null => ({}) as Window);
  vi.stubGlobal('open', opened);
  return opened;
}

test('a workspace that does not answer is shown as it last was, and words for it wait', async () => {
  const asked: Asked[] = [];
  const held = { ...COMMAND, id: 7, kind: 'chat', when: null, state: 'waiting' };
  served({
    'GET /api/workspace/projects': () => ({ ...PROJECTS, restart: null, away: AT }),
    'GET /api/workspace/commands': () => ({
      commands: [
        { ...held, folder: '/work/alpha', text: 'Novi izvoz' },
        { ...held, id: 8, kind: 'say', session: 'lead', text: 'i slike' },
      ],
    }),
    'POST /api/workspace/commands': async (request) => {
      asked.push((await request.json()) as Asked);
      return { ...held, id: 9, kind: 'cancel', state: 'done' };
    },
  });
  const { user } = open('/workspace', OWNER);
  await screen.findByText(/^Radni prostor se ne javlja/);
  const alpha = screen.getByRole('region', { name: 'Alpha' });
  for (const name of ['Otvori terminal', 'Otvori datoteke'])
    expect(within(alpha).getByRole('button', { name }).hasAttribute('disabled')).toBe(true);
  expect(await within(alpha).findByText('Novi izvoz')).toBeTruthy();
  expect(within(alpha).getByText('Čeka radni prostor')).toBeTruthy();
  const said = (await screen.findByText(/i slike/)).closest('li')!;
  within(said).getByRole('img', { name: 'Čeka radni prostor' });
  await user.click(within(said).getByRole('button', { name: 'Povuci poruku' }));
  expect(asked).toEqual([{ kind: 'cancel', text: '8' }]);
});

test('a new chat starts in its project with its first message', async () => {
  const asked: Asked[] = [];
  served({
    'POST /api/workspace/commands': async (request) => {
      const given = (await request.json()) as Asked;
      asked.push(given);
      return { ...COMMAND, ...given, id: 1, session: 'busy', state: 'done' };
    },
  });
  const { user } = open('/workspace', OWNER);
  const general = await screen.findByRole('region', { name: 'Općenito' });
  const [waiting, first] = screen.getAllByRole('region');
  expect(waiting.getAttribute('aria-label')).toBe('Čeka vas');
  expect(first).toBe(general);
  const alpha = screen.getByRole('region', { name: 'Alpha' });
  await user.click(within(alpha).getByRole('button', { name: 'Novi chat' }));
  const form = screen.getByRole('region', { name: 'Novi chat' });
  within(form).getByRole('heading', { name: 'Novi chat Alpha' });
  const start = within(form).getByRole('button', { name: 'Započni chat' });
  expect(start).toHaveProperty('disabled', true);
  expect(document.activeElement).toBe(
    within(form).getByRole('textbox', { name: 'Prva poruka chatu' }),
  );
  await user.keyboard('catchup');
  await user.click(start);
  await waitFor(() =>
    expect(asked).toEqual([{ kind: 'chat', folder: '/work/alpha', text: 'catchup' }]),
  );
  const chat = screen.getByRole('region', { name: 'Razgovor' });
  await within(chat).findByRole('heading', { name: /Nova tablica/ });
  expect(screen.queryByRole('region', { name: 'Novi chat' })).toBeNull();
});

test('the agent of a board asks for a new chat with its task written in, waiting for Enter', async () => {
  const asked: Asked[] = [];
  served(commanded(asked));
  const { user } = open(
    `/workspace?${new URLSearchParams({ folder: '/work/alpha', prompt: 'Provedi odgovore' })}`,
    OWNER,
  );
  const form = await screen.findByRole('region', { name: 'Novi chat' });
  within(form).getByRole('heading', { name: 'Novi chat Alpha' });
  expect(within(form).getByRole('textbox', { name: 'Prva poruka chatu' })).toHaveProperty(
    'value',
    'Provedi odgovore',
  );
  expect(asked).toEqual([]);
  await user.click(within(form).getByRole('button', { name: 'Započni chat' }));
  await waitFor(() =>
    expect(asked).toEqual([{ kind: 'chat', folder: '/work/alpha', text: 'Provedi odgovore' }]),
  );
});

test('a new chat pressed Enter twice, by a page too busy to show the first, is started once', async () => {
  const touch = globalThis.matchMedia;
  onTestFinished(() => void (globalThis.matchMedia = touch));
  vi.spyOn(globalThis, 'matchMedia').mockImplementation((query) =>
    query === '(pointer: fine)' ? Object.assign(touch(query), { matches: true }) : touch(query),
  );
  const asked: Asked[] = [];
  let answer = () => {};
  served({
    'POST /api/workspace/commands': async (request) => {
      const given = (await request.json()) as Asked;
      asked.push(given);
      await new Promise<void>((done) => (answer = done));
      return { ...COMMAND, ...given, id: 1, session: 'busy', state: 'done' };
    },
  });
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  await user.click(within(alpha).getByRole('button', { name: 'Novi chat' }));
  const field = screen.getByRole('textbox', { name: 'Prva poruka chatu' });
  await user.keyboard('catchup');
  fireEvent.keyDown(field, { key: 'Enter' });
  fireEvent.keyDown(field, { key: 'Enter' });
  await waitFor(() => expect(asked).toHaveLength(1));
  await user.keyboard('{Enter}');
  answer();
  const chat = await screen.findByRole('region', { name: 'Razgovor' });
  await within(chat).findByRole('heading', { name: /Nova tablica/ });
  expect(asked).toEqual([{ kind: 'chat', folder: '/work/alpha', text: 'catchup' }]);
});

test('a project shows its chats in use, and the others once it is opened', async () => {
  served();
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  within(alpha).getByRole('button', { name: /Nova tablica/ });
  expect(within(alpha).queryByRole('button', { name: /Popravak izvoza/ })).toBeNull();
  await user.click(within(alpha).getByRole('button', { name: /Alpha/, expanded: false }));
  within(alpha).getByRole('button', { name: /Popravak izvoza/ });
  await user.click(within(alpha).getByRole('button', { name: /Alpha/, expanded: true }));
  expect(within(alpha).queryByRole('button', { name: /Popravak izvoza/ })).toBeNull();
  const general = screen.getByRole('region', { name: 'Općenito' });
  expect(within(general).queryByRole('button', { name: /Općenito/ })).toBeNull();
});

test("a closed round's chats stand under their coordinator", async () => {
  const lead = { ...CHAT, id: 'lead-old', title: 'Koordinator kruga', at: AT, open: true };
  const member = {
    ...CHAT,
    id: 'member-old',
    title: 'Grupe pod koordinatorom',
    at: AT,
    open: false,
    state: 'closed',
    coordinator: 'lead-old',
  };
  const [general, alpha] = PROJECTS.projects;
  served({
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [general, { ...alpha, rounds: [], chats: [member, lead] }],
    }),
  });
  const { user } = open('/workspace', OWNER);
  const project = await screen.findByRole('region', { name: 'Alpha' });
  await user.click(within(project).getByRole('button', { name: /Alpha/, expanded: false }));
  const rows = within(project).getAllByRole('listitem');
  const led = rows.findIndex((row) =>
    within(row).queryByRole('button', { name: /Koordinator kruga/ }),
  );
  within(rows[led + 1]).getByRole('button', { name: /Grupe pod koordinatorom/ });
});

test('a project bears the name of its plan, else its folder capitalised', async () => {
  served({
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [
        ...PROJECTS.projects,
        { name: 'dida', path: '/work/dida', gate: null, plan: null, chats: [], rounds: [] },
        {
          name: 'opus-library',
          path: '/work/opus-library',
          gate: null,
          plan: { title: 'Plan OPUS', path: '/p/opus' },
          chats: [],
          rounds: [],
        },
      ],
    }),
  });
  open('/workspace', OWNER);
  await screen.findByRole('region', { name: 'Alpha' });
  screen.getByRole('region', { name: 'Dida' });
  screen.getByRole('region', { name: 'Opus-library' });
});

test("a project's plan opens from its menu and stands nowhere else on the page", async () => {
  served();
  const { user, router } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  expect(within(alpha).queryByText(/Plan Alpha/)).toBeNull();
  fireEvent.contextMenu(within(alpha).getByRole('heading', { name: /Alpha/ }));
  await user.click(await screen.findByRole('menuitem', { name: 'Otvori plan' }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/p/plan'));
});

test('a project the owner put under Others waits folded at the bottom and is moved back from its menu', async () => {
  const asked: Asked[] = [];
  const dida = { name: 'dida', path: '/work/dida', gate: null, plan: null, chats: [], rounds: [] };
  served({
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [...PROJECTS.projects, { ...dida, aside: true }],
    }),
    'POST /api/workspace/projects': async (request) => {
      asked.push((await request.json()) as Asked);
      return new Response(null, { status: 204 });
    },
  });
  const { user } = open('/workspace', OWNER);
  await screen.findByRole('region', { name: 'Alpha' });
  expect(screen.queryByRole('region', { name: 'Dida' })).toBeNull();
  await user.click(screen.getByRole('button', { name: /Ostali\s*1/, expanded: false }));
  const others = screen.getByRole('region', { name: 'Dida' });
  fireEvent.contextMenu(within(others).getByRole('heading', { name: 'Dida' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Vrati u glavne' }));
  await waitFor(() => expect(asked).toEqual([{ name: 'dida', aside: false }]));
});

test('a project in the main list is put under Others from its menu, the general one never', async () => {
  const asked: Asked[] = [];
  served({
    'POST /api/workspace/projects': async (request) => {
      asked.push((await request.json()) as Asked);
      return new Response(null, { status: 204 });
    },
  });
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  fireEvent.contextMenu(within(alpha).getByRole('heading', { name: /Alpha/ }));
  await user.click(await screen.findByRole('menuitem', { name: 'Premjesti u Ostale' }));
  await waitFor(() => expect(asked).toEqual([{ name: 'alpha', aside: true }]));
  const general = screen.getByRole('region', { name: 'Općenito' });
  fireEvent.contextMenu(within(general).getByRole('heading', { name: 'Općenito' }));
  expect(screen.queryByRole('menuitem', { name: 'Premjesti u Ostale' })).toBeNull();
});

test('what an older copy of the workspace lacks is shown read-only among the turns, a lost chat locked', async () => {
  const lost = { ...CHAT, id: 'lost', title: 'Izvoz slika', at: AT, open: true, state: 'lost' };
  const [, alpha] = PROJECTS.projects;
  served({
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [PROJECTS.projects[0], { ...alpha, chats: [lost, ...alpha.chats] }],
    }),
    'GET /api/workspace/chats/:session': (_request, { session }) => ({
      id: session,
      title: session === 'lost' ? 'Izvoz slika' : null,
      state: session === 'lost' ? 'lost' : 'idle',
      waitingFor: null,
      said:
        session === 'lost'
          ? [{ role: 'user', text: 'izvezi slike', at: AT, lost: true }]
          : [
              { role: 'user', text: 'napravi', at: AT },
              { role: 'user', text: 'pushaj', at: AT, lost: true },
              { role: 'user', text: 'nastavi', at: AT },
            ],
      lost: AT,
    }),
  });
  const { user } = open('/workspace', OWNER);
  const project = await screen.findByRole('region', { name: 'Alpha' });
  const row = within(project).getByRole('button', { name: /Izvoz slika/ });
  within(row).getByRole('img', { name: 'Nije u radnom prostoru' });
  await user.click(row);
  const chat = screen.getByRole('region', { name: 'Razgovor' });
  const said = (await within(chat).findByText('izvezi slike')).closest('li')!;
  expect(said.textContent).toContain('Nije u radnom prostoru');
  expect(within(chat).getByRole('textbox', { name: 'Poruka chatu' }).matches(':disabled')).toBe(
    true,
  );
  await user.click(within(project).getByRole('button', { name: /Nova tablica/ }));
  const pushaj = (await within(chat).findByText('pushaj')).closest('li')!;
  expect(pushaj.textContent).toContain('Nije u radnom prostoru');
  expect(within(chat).getByText('nastavi').closest('li')!.textContent).not.toContain(
    'Nije u radnom prostoru',
  );
  expect(within(chat).getByRole('textbox', { name: 'Poruka chatu' }).matches(':disabled')).toBe(
    false,
  );
});

test('an earlier chat is read here, and so is one at work', async () => {
  served();
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  await user.click(within(alpha).getByRole('button', { name: /Alpha/, expanded: false }));
  const free = screen.getByRole('button', { name: /Popravak izvoza/ });
  await user.click(free);
  expect(free.getAttribute('aria-current')).toBe('true');
  const chat = screen.getByRole('region', { name: 'Razgovor' });
  await within(chat).findByRole('heading', { name: /Popravak izvoza/ });
  const busy = screen.getByRole('button', { name: /Nova tablica/ });
  within(busy).getByRole('img', { name: 'Gotov' });
  await user.click(busy);
  await within(chat).findByRole('heading', { name: /Nova tablica/ });
});

function commanded(asked: Asked[]) {
  return {
    'POST /api/workspace/commands': async (request: Request) => {
      const given = (await request.json()) as Asked;
      asked.push(given);
      return { ...COMMAND, ...given, id: asked.length, state: 'sent' };
    },
  };
}

test('a round shows what each of its chats is doing and is started from here', async () => {
  const asked: Asked[] = [];
  served(commanded(asked));
  const { user } = open('/workspace', OWNER);
  const round = await screen.findByRole('region', { name: /^Krug / });
  const row = (name: RegExp) => within(round).getByRole('button', { name });
  within(row(/Plan kruga/)).getByText('Koordinator');
  within(row(/Plan kruga/)).getByRole('img', { name: 'Gotov' });
  within(row(/Kod → Krugovi/)).getByRole('img', { name: 'Radi' });
  within(row(/Grupe u panelu/)).getByRole('img', { name: 'Čeka vas: input needed' });
  expect(within(round).queryByRole('button', { name: /Pomoćnici e2e/ })).toBeNull();
  const unsent = within(round).getByText(/Pomoćnici e2e/, { selector: 'summary span' });
  await user.click(unsent);
  expect(unsent.closest('details')?.open).toBe(true);
  within(round).getByText(/Područje: e2e\/tests\/helpers/);
  expect(within(round).queryByRole('button', { name: 'Objedini' })).toBeNull();
  expect(within(round).queryByRole('button', { name: 'Pushaj' })).toBeNull();
  await user.click(within(round).getByRole('button', { name: /^Pokreni chatove \(\d+\)$/ }));
  expect(within(round).queryByRole('checkbox')).toBeNull();
  fireEvent.contextMenu(row(/Plan kruga/));
  const auto = await screen.findByRole('menuitemcheckbox', { name: 'Objedini sam' });
  expect(auto.getAttribute('aria-checked')).toBe('true');
  await user.click(auto);
  const id = ROUND.id;
  await waitFor(() =>
    expect(asked).toEqual([
      { kind: 'start', round: id },
      { kind: 'auto', round: id, text: 'off' },
    ]),
  );
});

const OTHER_ROUND = {
  ...ROUND,
  id: 'alpha-20261111-1500',
  coordinator: { ...ROUND.coordinator, id: 'other', name: 'alpha-77', title: 'Uvoz tablica' },
  chats: [],
};

test('a chat is moved under a coordinator of its project from its menu', async () => {
  const asked: Asked[] = [];
  served({
    ...commanded(asked),
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [{ ...PROJECTS.projects[1], rounds: [ROUND, OTHER_ROUND] }],
    }),
  });
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  fireEvent.contextMenu(within(alpha).getByRole('button', { name: /Nova tablica/ }));
  (await screen.findByRole('menuitem', { name: 'Premjesti pod' })).focus();
  await user.keyboard('{ArrowRight}');
  (await screen.findByRole('menuitem', { name: 'Uvoz tablica' })).focus();
  await user.keyboard('{Enter}');
  await waitFor(() =>
    expect(asked).toEqual([{ kind: 'move', session: 'busy', round: OTHER_ROUND.id }]),
  );
  const lead = screen.getByRole('region', { name: 'Krug Plan kruga' });
  fireEvent.contextMenu(within(lead).getByRole('button', { name: /Kod → Krugovi/ }));
  (await screen.findByRole('menuitem', { name: 'Premjesti pod' })).focus();
  await user.keyboard('{ArrowRight}');
  await screen.findByRole('menuitem', { name: 'Uvoz tablica' });
  expect(screen.queryByRole('menuitem', { name: 'Plan kruga' })).toBeNull();
});

test('a coordinator dropped on another brings its round along, a chat of another project is not taken', async () => {
  const asked: Asked[] = [];
  const beta = {
    ...PROJECTS.projects[1],
    name: 'beta',
    path: '/work/beta',
    plan: null,
    chats: [{ ...CHAT, id: 'far', title: 'Drugi projekt', at: '2026-11-08T09:00:00Z', open: true }],
    rounds: [],
  };
  served({
    ...commanded(asked),
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [{ ...PROJECTS.projects[1], rounds: [ROUND, OTHER_ROUND] }, beta],
    }),
  });
  open('/workspace', OWNER);
  const target = await screen.findByRole('region', { name: 'Krug Uvoz tablica' });
  const source = screen.getByRole('region', { name: 'Krug Plan kruga' });
  const lead = within(source).getByRole('button', { name: /Plan kruga/ }).parentElement!;
  const dataTransfer = {
    types: ['text/plain'],
    setData: () => undefined,
    effectAllowed: '',
    dropEffect: '',
  };
  fireEvent.dragStart(lead, { dataTransfer });
  expect(fireEvent.dragOver(source, { dataTransfer })).toBe(true);
  expect(fireEvent.dragOver(target, { dataTransfer })).toBe(false);
  fireEvent.drop(target, { dataTransfer });
  await waitFor(() =>
    expect(asked).toEqual([{ kind: 'move', session: 'lead', round: OTHER_ROUND.id }]),
  );
  const far = screen.getByRole('button', { name: /Drugi projekt/ }).parentElement!;
  fireEvent.dragStart(far, { dataTransfer });
  expect(fireEvent.dragOver(target, { dataTransfer })).toBe(true);
  fireEvent.dragEnd(far);
});

test('a move the workspace refuses says why under the round it was dropped on', async () => {
  const asked: Asked[] = [];
  served({
    ...commanded(asked),
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [{ ...PROJECTS.projects[1], rounds: [ROUND, OTHER_ROUND] }],
    }),
    'GET /api/workspace/commands': () => ({
      commands: asked.map((given, at) => ({
        ...COMMAND,
        ...given,
        id: at + 1,
        state: 'failed',
        error: 'asked',
      })),
    }),
  });
  open('/workspace', OWNER);
  const target = await screen.findByRole('region', { name: 'Krug Uvoz tablica' });
  const chat = screen.getByRole('button', { name: /Nova tablica/ }).parentElement!;
  const dataTransfer = { types: ['text/plain'], setData: () => undefined, effectAllowed: '' };
  fireEvent.dragStart(chat, { dataTransfer });
  fireEvent.dragOver(target, { dataTransfer });
  fireEvent.drop(target, { dataTransfer });
  await within(target).findByText('Koordinatoru je naredba već poslana.');
});

const DONE = { state: 'done', text: 'Grana sa8, sve zeleno.', at: '2026-11-11T14:00:00Z' };

const FINISHED_ROUND = {
  ...ROUND,
  started: '2026-11-11T13:29:00Z',
  finished: true,
  chats: [
    { ...ROUND.chats[0], state: 'idle', at: '2026-11-11T14:00:00Z', report: DONE, shown: 'done' },
    {
      ...ROUND.chats[1],
      state: 'closed',
      waitingFor: null,
      at: '2026-11-11T14:10:00Z',
      report: DONE,
      shown: 'done',
    },
  ],
};

test('a session named as its title is not named twice beneath it', async () => {
  const named = {
    ...ROUND,
    coordinator: {
      ...ROUND.coordinator,
      name: 'Kod: limiti i memorija',
      title: 'Kod: limiti i memorija',
    },
  };
  served({
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [{ ...PROJECTS.projects[1], chats: [], rounds: [named] }],
    }),
  });
  open('/workspace', OWNER);
  const round = await screen.findByRole('region', { name: /^Krug / });
  const lead = within(round).getByRole('button', { name: /Kod: limiti i memorija/ });
  expect(within(lead).getAllByText('Kod: limiti i memorija')).toHaveLength(1);
  within(lead).getByText('Koordinator');
});

const UNPUSHED = { ...GATE, checked: { tree: 'd'.repeat(40), at: '2026-11-11T16:00:00Z' } };

test('a round whose chats all finished is not offered to consolidate, as it does so itself', async () => {
  served({
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [{ ...PROJECTS.projects[1], chats: [], rounds: [FINISHED_ROUND] }],
    }),
  });
  open('/workspace', OWNER);
  const round = await screen.findByRole('region', { name: /^Krug / });
  within(round).getByRole('button', { name: /Plan kruga/ });
  expect(within(round).queryByRole('button', { name: 'Objedini' })).toBeNull();
  expect(within(round).queryByRole('button', { name: 'Pushaj' })).toBeNull();
});

test('a consolidated round with a green tree not yet pushed is offered Pushaj instead', async () => {
  const asked: Asked[] = [];
  const consolidated = {
    ...FINISHED_ROUND,
    coordinator: { ...FINISHED_ROUND.coordinator, at: '2026-11-11T16:05:00Z' },
  };
  served({
    ...commanded(asked),
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [{ ...PROJECTS.projects[1], gate: UNPUSHED, chats: [], rounds: [consolidated] }],
    }),
    'GET /api/workspace/commands': () => ({
      commands: [
        {
          ...COMMAND,
          id: 3,
          kind: 'consolidate',
          round: ROUND.id,
          state: 'done',
          changed_at: '2026-11-11T15:00:00Z',
        },
      ],
    }),
  });
  const { user } = open('/workspace', OWNER);
  const round = await screen.findByRole('region', { name: /^Krug / });
  await user.click(await within(round).findByRole('button', { name: 'Pushaj' }));
  expect(within(round).queryByRole('button', { name: 'Objedini' })).toBeNull();
  await waitFor(() => expect(asked).toEqual([{ kind: 'push', round: ROUND.id }]));
});

test('a round with a chat cut short is not finished: the chat shows so and no push is offered', async () => {
  const cut = {
    ...FINISHED_ROUND,
    coordinator: { ...FINISHED_ROUND.coordinator, at: '2026-11-11T16:05:00Z' },
    finished: false,
    chats: [
      FINISHED_ROUND.chats[0],
      { ...FINISHED_ROUND.chats[1], cut: true, report: null, shown: 'cut' },
    ],
  };
  served({
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [{ ...PROJECTS.projects[1], gate: UNPUSHED, chats: [], rounds: [cut] }],
    }),
    'GET /api/workspace/commands': () => ({
      commands: [
        {
          ...COMMAND,
          id: 3,
          kind: 'consolidate',
          round: ROUND.id,
          state: 'done',
          changed_at: '2026-11-11T15:00:00Z',
        },
      ],
    }),
  });
  open('/workspace', OWNER);
  const round = await screen.findByRole('region', { name: /^Krug / });
  within(within(round).getByRole('button', { name: /Grupe u panelu/ })).getByRole('img', {
    name: 'Prekinut',
  });
  expect(within(round).queryByRole('button', { name: 'Pushaj' })).toBeNull();
});

test('a chat of a round at rest shows what it reported, and one that did not report says so', async () => {
  const reporting = {
    ...FINISHED_ROUND,
    finished: false,
    chats: [
      {
        ...FINISHED_ROUND.chats[0],
        report: { state: 'waiting', text: 'Koja grana?', at: '2026-11-11T14:00:00Z' },
        shown: 'waiting',
      },
      { ...FINISHED_ROUND.chats[1], report: null, shown: 'unreported' },
    ],
  };
  served({
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [{ ...PROJECTS.projects[1], gate: UNPUSHED, chats: [], rounds: [reporting] }],
    }),
  });
  open('/workspace', OWNER);
  const round = await screen.findByRole('region', { name: /^Krug / });
  const asking = within(round).getByRole('button', { name: /Kod → Krugovi/ });
  const silent = within(round).getByRole('button', { name: /Grupe u panelu/ });
  within(asking).getByRole('img', { name: 'Čeka vas' });
  within(asking).getByText('Koja grana?');
  within(silent).getByRole('img', { name: 'Nije javio' });
  expect(within(round).queryByRole('button', { name: 'Pushaj' })).toBeNull();
});

test('the coordinator of a closed round is told to push while its green tree waits', async () => {
  const asked: Asked[] = [];
  const project = (gate: typeof GATE) => ({
    ...PROJECTS.projects[1],
    gate,
    rounds: [],
    chats: [
      { ...CHAT, id: 'lead', title: 'Plan kruga', at: AT, open: false, state: 'closed' },
      {
        ...CHAT,
        id: 'member',
        title: 'Kod → Krugovi',
        at: AT,
        open: false,
        state: 'closed',
        coordinator: 'lead',
      },
    ],
  });
  served({
    ...commanded(asked),
    'GET /api/workspace/projects': () => ({ ...PROJECTS, projects: [project(UNPUSHED)] }),
  });
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  await user.click(within(alpha).getByRole('button', { name: 'Pushaj' }));
  await waitFor(() => expect(asked).toEqual([{ kind: 'push', session: 'lead' }]));
});

test('a word sent to the coordinator holds the others back until it is taken', async () => {
  served({
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [{ ...PROJECTS.projects[1], rounds: [{ ...ROUND, asked: 'pushaj' }] }],
    }),
  });
  open('/workspace', OWNER);
  const round = await screen.findByRole('region', { name: /^Krug / });
  within(round).getByText('Koordinatoru je poslano „pushaj”.');
  expect(within(round).queryByRole('button', { name: 'Objedini' })).toBeNull();
  expect(within(round).queryByRole('button', { name: 'Pushaj' })).toBeNull();
});

test('a new round starts a coordinator told what to divide', async () => {
  const asked: Asked[] = [];
  served(commanded(asked));
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  await user.click(within(alpha).getByRole('button', { name: 'Novi krug' }));
  const form = screen.getByRole('region', { name: 'Novi krug' });
  await user.type(
    within(form).getByRole('textbox', { name: 'Što krug treba napraviti' }),
    'tablice i pošta',
  );
  await user.click(within(form).getByRole('button', { name: 'Otvori koordinatora' }));
  await waitFor(() =>
    expect(asked).toEqual([
      { kind: 'chat', folder: '/work/alpha', text: 'nastavi: tablice i pošta' },
    ]),
  );
});

test('a project shows only the run of its gate that failed, and what each chat holds and changed', async () => {
  served();
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  const failed = within(alpha).getByText(/^Noćni run pao \(3\) .* · nije zadnji push$/);
  expect(failed.className).toContain('text-danger');
  expect(within(alpha).queryByText(/^Push /)).toBeNull();
  await user.click(within(alpha).getByRole('button', { name: /Alpha/, expanded: false }));
  within(within(alpha).getByRole('button', { name: /Popravak izvoza/ })).getByText('81k');
  const large = within(within(alpha).getByRole('button', { name: /Kod → Krugovi/ })).getByText(
    '312k',
  );
  expect(large.className).toContain('text-danger');
  within(within(alpha).getByRole('button', { name: /Kod → Krugovi/ })).getByText('+309');
});

test('the workspace restarts only when nothing runs in it, and after it is confirmed', async () => {
  const asked: Asked[] = [];
  const restarted = vi.fn(commanded(asked)['POST /api/workspace/commands']);
  served({ 'POST /api/workspace/commands': restarted });
  const { user } = open('/workspace', OWNER);
  await user.click(await screen.findByRole('button', { name: 'Restartaj radni prostor' }));
  const dialog = await screen.findByRole('alertdialog');
  within(dialog).getByText(/svi chatovi \(4\)/);
  await user.click(within(dialog).getByRole('button', { name: 'Restartaj radni prostor' }));
  await waitFor(() => expect(asked).toEqual([{ kind: 'restart' }]));
  await screen.findByRole('button', { name: 'Radni prostor se restarta' });
});

const AT_WORK = {
  id: 'one',
  name: 'alpha-de',
  state: 'working',
  title: 'Kod → Krugovi',
  project: 'dida',
  folder: '/work/dida',
  hosted: true,
};

test('a check or a release running holds every restart, and the dialog names it', async () => {
  served({
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      restart: {
        ...IDLE,
        working: [AT_WORK],
        scripts: [{ script: 'check-full', kind: 'night', project: 'alpha' }],
      },
    }),
  });
  const { user } = open('/workspace', OWNER);
  await user.click(await screen.findByRole('button', { name: 'Restartaj radni prostor' }));
  const dialog = await screen.findByRole('dialog');
  within(dialog).getByRole('button', { name: /Kod → Krugovi.*Dida.*Radi/ });
  within(dialog).getByText('Provjera (alpha)');
  expect(within(dialog).getByRole('button', { name: 'Neka završe, pa restartaj' })).toHaveProperty(
    'disabled',
    true,
  );
  expect(within(dialog).getByRole('button', { name: 'Prisilni restart' })).toHaveProperty(
    'disabled',
    true,
  );
});

test.each([
  ['Neka završe, pa restartaj', 'finish'],
  ['Prisilni restart', 'force'],
])(
  'chats at work are listed and the restart lets them finish or forces it (%s)',
  async (label, text) => {
    const asked: Asked[] = [];
    served({
      ...commanded(asked),
      'GET /api/workspace/projects': () => ({
        ...PROJECTS,
        restart: {
          ...IDLE,
          working: [
            AT_WORK,
            { ...AT_WORK, id: 'two', project: null, folder: '/tmp/probe', title: 'Probe' },
          ],
        },
      }),
    });
    const { user } = open('/workspace', OWNER);
    await user.click(await screen.findByRole('button', { name: 'Restartaj radni prostor' }));
    const dialog = await screen.findByRole('dialog');
    within(dialog).getByText('Ovi chatovi rade ili vas čekaju, a restart ih prekida:');
    within(dialog).getByRole('button', { name: /Probe.*\/tmp\/probe/ });
    await user.click(within(dialog).getByRole('button', { name: label }));
    await waitFor(() => expect(asked).toEqual([{ kind: 'restart', text }]));
  },
);

test('a restart waiting for the chats is cancelled or forced from the same button', async () => {
  const asked: Asked[] = [];
  served({
    ...commanded(asked),
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      restart: { ...IDLE, working: [AT_WORK], pending: { id: 7, since: '2026-12-01T12:00:00Z' } },
    }),
  });
  const { user } = open('/workspace', OWNER);
  await user.click(await screen.findByRole('button', { name: 'Restart čeka chatove' }));
  const dialog = await screen.findByRole('dialog');
  within(dialog).getByText('Restart čeka da ovi chatovi završe:');
  expect(within(dialog).queryByRole('button', { name: 'Neka završe, pa restartaj' })).toBeNull();
  await user.click(within(dialog).getByRole('button', { name: 'Otkaži restart' }));
  await waitFor(() => expect(asked).toEqual([{ kind: 'cancel', text: '7' }]));
});

test('a chat compacting shows how far it has come on the usual length of a compaction', async () => {
  const since = new Date(Date.now() - 30_000).toISOString();
  served({
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [
        {
          ...PROJECTS.projects[1],
          chats: [
            {
              ...PROJECTS.projects[1].chats[1],
              state: 'working',
              compacting: { since, expected: 60_000 },
            },
          ],
          rounds: [],
        },
      ],
    }),
  });
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  const row = within(alpha).getByRole('button', { name: /Nova tablica/ });
  within(row).getByRole('img', { name: 'Sažima' });
  const bar = within(row).getByRole('progressbar', { name: 'Sažima' });
  expect(Number(bar.getAttribute('aria-valuenow'))).toBeGreaterThanOrEqual(50);
  expect(within(row).getByText(/^0:3\d \/ 1:00$/)).toBeTruthy();
  await user.click(row);
  const chat = screen.getByRole('region', { name: 'Razgovor' });
  expect(await within(chat).findByRole('progressbar', { name: 'Sažima' })).toBeTruthy();
});

test('a chat at work here is stopped beside Send, one at work elsewhere is stopped there', async () => {
  const asked: Asked[] = [];
  served({
    ...commanded(asked),
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [
        {
          ...PROJECTS.projects[1],
          chats: [{ ...PROJECTS.projects[1].chats[1], state: 'working' }],
          rounds: [
            { ...ROUND, coordinator: { ...ROUND.coordinator, state: 'working', hosted: true } },
          ],
        },
      ],
    }),
  });
  const { user } = open('/workspace', OWNER);
  const chat = await screen.findByRole('region', { name: 'Razgovor' });
  await within(chat).findByRole('heading', { name: /Plan kruga/ });
  await user.click(within(chat).getByRole('button', { name: 'Zaustavi' }));
  await waitFor(() => expect(asked).toEqual([{ kind: 'stop', session: 'lead' }]));
  const alpha = screen.getByRole('region', { name: 'Alpha' });
  await user.click(within(alpha).getByRole('button', { name: /Nova tablica/ }));
  await within(chat).findByRole('heading', { name: /Nova tablica/ });
  expect(within(chat).getByRole('button', { name: 'Zaustavi' })).toHaveProperty('disabled', true);
});

test('an idle chat offers no Stop', async () => {
  served();
  open('/workspace', OWNER);
  const chat = await screen.findByRole('region', { name: 'Razgovor' });
  await within(chat).findByRole('heading', { name: /Plan kruga/ });
  expect(within(chat).queryByRole('button', { name: 'Zaustavi' })).toBeNull();
});

test('an image pasted into the message shows small, can be taken off and goes with the words', async () => {
  const asked: Asked[] = [];
  const stored = 'f'.repeat(64);
  served({
    ...commanded(asked),
    'POST /api/uploads': async (request) => {
      const { size } = (await request.json()) as { size: number };
      const blob = { sha256: stored, size, media_type: 'image/png' };
      return { id: 'u', size, received: size, chunk: size, blob };
    },
  });
  vi.stubGlobal('createImageBitmap', async () => ({ width: 40, height: 30, close: () => {} }));
  URL.createObjectURL = () => 'blob:picture';
  URL.revokeObjectURL = () => {};
  const { user } = open('/workspace', OWNER);
  const chat = await screen.findByRole('region', { name: 'Razgovor' });
  const field = await within(chat).findByRole('textbox', { name: 'Poruka chatu' });
  const png = () => new File([new Uint8Array(8)], 'snimka.png', { type: 'image/png' });
  const pasted = (files: File[]) =>
    fireEvent.paste(field, { clipboardData: { files, getData: () => '' } });
  pasted([png()]);
  const images = await within(chat).findByRole('list', { name: 'Slike uz poruku' });
  await user.click(within(images).getByRole('button', { name: 'Ukloni sliku' }));
  expect(within(chat).queryByRole('list', { name: 'Slike uz poruku' })).toBeNull();
  pasted([png()]);
  await within(chat).findByRole('list', { name: 'Slike uz poruku' });
  await user.type(field, 'Što je ovo?');
  const send = within(chat).getByRole('button', { name: 'Pošalji' });
  await waitFor(() => expect(send).toHaveProperty('disabled', false));
  await user.click(send);
  await waitFor(() =>
    expect(asked).toEqual([
      { kind: 'say', session: 'lead', text: 'Što je ovo?', images: [stored] },
    ]),
  );
  await waitFor(() =>
    expect(within(chat).queryByRole('list', { name: 'Slike uz poruku' })).toBeNull(),
  );
  pasted([png(), png(), png(), png(), png()]);
  await within(chat).findByText('Uz poruku idu najviše četiri slike.');
});

test('a right click pastes into the message where the caret stands, and says when the browser refuses', async () => {
  served(commanded([]));
  open('/workspace', OWNER);
  const chat = await screen.findByRole('region', { name: 'Razgovor' });
  const field = await within(chat).findByRole('textbox', { name: 'Poruka chatu' });
  const read = vi.fn(async () => [
    {
      types: ['text/plain'],
      getType: async () => new Blob(['lijepim ']),
    },
  ]);
  const held = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { read } });
  onTestFinished(() => {
    if (held) Object.defineProperty(navigator, 'clipboard', held);
    else Reflect.deleteProperty(navigator, 'clipboard');
  });
  fireEvent.change(field, { target: { value: 'Ovdje tekst' } });
  (field as HTMLTextAreaElement).setSelectionRange(6, 6);
  fireEvent.contextMenu(field);
  await waitFor(() => expect(field).toHaveProperty('value', 'Ovdje lijepim tekst'));
  read.mockRejectedValue(new Error('NotAllowedError'));
  fireEvent.contextMenu(field);
  await within(chat).findByText(/Preglednik ne dopušta Ponistri čitanje međuspremnika/);
});

test('the chat shows its model, and a click on it chooses another for its next answer', async () => {
  const asked: Asked[] = [];
  const models = [
    { engine: 'claude', value: 'opus', name: 'Opus 5.5', resolved: 'claude-opus-5-5' },
    { engine: 'claude', value: 'sonnet', name: 'Sonnet 5.5', resolved: 'claude-sonnet-5-5' },
    { engine: 'codex', value: 'gpt-a', name: 'GPT A', resolved: 'gpt-a' },
  ];
  const lead = { ...ROUND.coordinator, model: 'claude-opus-5-5' };
  served({
    ...commanded(asked),
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      models,
      projects: [{ ...PROJECTS.projects[1], rounds: [{ ...ROUND, coordinator: lead }] }],
    }),
  });
  const { user } = open('/workspace', OWNER);
  const chat = await screen.findByRole('region', { name: 'Razgovor' });
  await user.click(await within(chat).findByRole('button', { name: 'Model: Opus 5.5' }));
  expect(screen.getByRole('menuitemradio', { name: 'Opus 5.5' })).toHaveProperty(
    'ariaChecked',
    'true',
  );
  expect(screen.queryByRole('menuitemradio', { name: 'GPT A' })).toBeNull();
  await user.click(screen.getByRole('menuitemradio', { name: 'Sonnet 5.5' }));
  await waitFor(() => expect(asked).toEqual([{ kind: 'model', session: 'lead', text: 'sonnet' }]));
});

test('the chat shows the effort it thinks at, and a click on it chooses another its model offers', async () => {
  const asked: Asked[] = [];
  const efforts = [
    { value: 'high', name: 'High' },
    { value: 'max', name: 'Max' },
  ];
  const models = [
    {
      engine: 'claude',
      value: 'opus',
      name: 'Opus 5.5',
      resolved: 'claude-opus-5-5',
      efforts,
    },
    {
      engine: 'claude',
      value: 'haiku',
      name: 'Haiku 5.5',
      resolved: 'claude-haiku-5-5',
      efforts: [],
    },
  ];
  const lead = { ...ROUND.coordinator, model: 'claude-opus-5-5', effort: 'high' };
  served({
    ...commanded(asked),
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      models,
      projects: [{ ...PROJECTS.projects[1], rounds: [{ ...ROUND, coordinator: lead }] }],
    }),
  });
  const { user } = open('/workspace', OWNER);
  const chat = await screen.findByRole('region', { name: 'Razgovor' });
  await user.click(await within(chat).findByRole('button', { name: 'Razina razmišljanja: High' }));
  expect(screen.getByRole('menuitemradio', { name: 'High' })).toHaveProperty('ariaChecked', 'true');
  await user.click(screen.getByRole('menuitemradio', { name: 'Max' }));
  await waitFor(() => expect(asked).toEqual([{ kind: 'effort', session: 'lead', text: 'max' }]));
});

const ENGINE = {
  installed: true,
  signedIn: true,
  plan: null,
  usage: null,
  signing: null,
  refused: null,
};
const CLAUDE = { ...ENGINE, name: 'claude', title: 'Claude', vendor: 'Anthropic' };
const CODEX = { ...ENGINE, name: 'codex', title: 'Codex', vendor: 'OpenAI' };

test('a new chat starts on the model of any engine signed in, offered by engine', async () => {
  const asked: Asked[] = [];
  served({
    ...commanded(asked),
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      models: [
        {
          engine: 'claude',
          value: 'opus',
          name: 'Opus 5.5',
          resolved: 'claude-opus-5-5',
          standard: true,
        },
        { engine: 'codex', value: 'gpt-a', name: 'GPT A', resolved: 'gpt-a', standard: true },
      ],
      engines: [CLAUDE, CODEX],
    }),
  });
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  await user.click(within(alpha).getByRole('button', { name: 'Novi chat' }));
  const form = screen.getByRole('region', { name: 'Novi chat' });
  await user.click(within(form).getByRole('button', { name: 'Model: Opus 5.5' }));
  screen.getByRole('menuitem', { name: 'Codex' }).focus();
  await user.keyboard('{ArrowRight}');
  (await screen.findByRole('menuitemradio', { name: 'GPT A' })).focus();
  await user.keyboard('{Enter}');
  await within(form).findByRole('button', { name: 'Model: Codex · GPT A' });
  await user.click(within(form).getByRole('textbox', { name: 'Prva poruka chatu' }));
  await user.keyboard('pregledaj');
  await user.click(within(form).getByRole('button', { name: 'Započni chat' }));
  await waitFor(() =>
    expect(asked).toEqual([
      { kind: 'chat', folder: '/work/alpha', text: 'pregledaj', model: 'gpt-a', engine: 'codex' },
    ]),
  );
});

test('the default models of Engines open the form, a chat leaving them to the workspace and a round naming its coordinator', async () => {
  const asked: Asked[] = [];
  const efforts = [{ value: 'xhigh', name: 'Xhigh' }];
  served({
    ...commanded(asked),
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      models: [
        { ...OFFERED[0], efforts: [] },
        {
          engine: 'codex',
          value: 'gpt-a',
          name: 'GPT A',
          resolved: 'gpt-a',
          standard: true,
          efforts,
        },
      ],
      engines: [CLAUDE, CODEX],
      defaults: {
        chat: { engine: 'codex', model: 'gpt-a', effort: 'xhigh' },
        coordinator: { engine: 'codex', model: 'gpt-a', effort: 'xhigh' },
      },
    }),
  });
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  await user.click(within(alpha).getByRole('button', { name: 'Novi chat' }));
  let form = screen.getByRole('region', { name: 'Novi chat' });
  within(form).getByRole('button', { name: 'Model: Codex · GPT A' });
  await user.keyboard('pregledaj');
  await user.click(within(form).getByRole('button', { name: 'Započni chat' }));
  await waitFor(() => expect(asked).toHaveLength(1));
  await user.click(within(alpha).getByRole('button', { name: 'Novi krug' }));
  form = screen.getByRole('region', { name: 'Novi krug' });
  await user.click(within(form).getByRole('button', { name: 'Otvori koordinatora' }));
  await waitFor(() =>
    expect(asked).toEqual([
      { kind: 'chat', folder: '/work/alpha', text: 'pregledaj' },
      {
        kind: 'chat',
        folder: '/work/alpha',
        text: 'nastavi',
        engine: 'codex',
        model: 'gpt-a',
        effort: 'xhigh',
      },
    ]),
  );
});

const TWO_ENGINES = {
  models: [
    {
      engine: 'claude',
      value: 'opus',
      name: 'Opus 5.5',
      resolved: 'claude-opus-5-5',
      standard: true,
    },
    { engine: 'codex', value: 'gpt-a', name: 'GPT A', resolved: 'gpt-a', standard: true },
  ],
  engines: [CLAUDE, CODEX],
};

const favoriteModel = {
  engine: 'codex',
  value: 'sample',
  name: 'Sample',
  resolved: 'sample',
  standard: true,
  efforts: [
    { value: 'medium', name: 'Medium' },
    { value: 'high', name: 'High' },
  ],
};
const favoriteRole = { engine: 'codex', model: 'sample' };
const favoritePair = {
  id: 'selection',
  name: 'Focus',
  coordinator: { ...favoriteRole, effort: 'high' },
  worker: { ...favoriteRole, effort: 'medium' },
};

test('a favorite saves the two efforts and is pinned to one project, separate from a single chat', async () => {
  const commands: Asked[] = [];
  const writes: unknown[] = [];
  let saved = false;
  let pinned = false;
  served({
    ...commanded(commands),
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      roundWorkers: true,
      roundFavorites: true,
      engines: [CODEX],
      models: [favoriteModel],
      defaults: {
        chat: null,
        coordinator: null,
        favorites: saved ? [favoritePair] : [],
        projectFavorites: pinned ? { '/work/alpha': 'selection' } : {},
      },
    }),
    'POST /api/workspace/defaults': async (request: Request) => {
      const body = await request.json();
      writes.push(body);
      if (body.favorite.action === 'save') saved = true;
      if (body.favorite.action === 'pin') pinned = !!body.favorite.id;
      return favoritePair;
    },
  });
  const { user } = open('/workspace', OWNER);
  const alpha = within(await screen.findByRole('region', { name: 'Alpha' }));
  await user.click(alpha.getByRole('button', { name: 'Novi krug' }));
  const form = within(screen.getByRole('region', { name: 'Novi krug' }));
  await user.click(form.getByRole('button', { name: 'Izvođači: Odabire koordinator' }));
  await user.click(screen.getByRole('menuitemradio', { name: 'Isti model kao koordinator' }));
  await user.selectOptions(
    form.getByRole('combobox', { name: 'Razina razmišljanja koordinatora' }),
    'high',
  );
  await user.selectOptions(
    form.getByRole('combobox', { name: 'Razina razmišljanja izvođača' }),
    'medium',
  );
  await user.click(form.getByRole('button', { name: 'Spremi u favorite' }));
  const name = within(screen.getByRole('dialog'));
  await user.type(name.getByRole('textbox'), 'Focus');
  await user.click(name.getByRole('button', { name: 'Spremi' }));
  await user.click(await form.findByRole('button', { name: 'Koristi za ovaj projekt' }));
  await form.findByRole('button', { name: 'Ukloni zadani odabir projekta' });
  expect(writes).toEqual([
    {
      favorite: {
        action: 'save',
        name: 'Focus',
        coordinator: favoritePair.coordinator,
        worker: favoritePair.worker,
      },
    },
    { favorite: { action: 'pin', folder: '/work/alpha', id: 'selection' } },
  ]);
  await user.click(alpha.getByRole('button', { name: 'Novi chat' }));
  expect(screen.queryByRole('combobox', { name: 'Favoriti' })).toBeNull();
  await user.click(alpha.getByRole('button', { name: 'Novi krug' }));
  const again = within(screen.getByRole('region', { name: 'Novi krug' }));
  expect(again.getByRole<HTMLSelectElement>('combobox', { name: 'Favoriti' }).value).toBe(
    'selection',
  );
  await user.click(again.getByRole('button', { name: 'Otvori koordinatora' }));
  await waitFor(() =>
    expect(commands).toEqual([
      { kind: 'chat', folder: '/work/alpha', text: 'nastavi', favorite: 'selection' },
    ]),
  );
});

test('missing models block the pinned favorite and measured tokens remain visible after deletion', async () => {
  served({
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      roundWorkers: true,
      roundFavorites: true,
      engines: [CLAUDE],
      models: OFFERED,
      defaults: {
        chat: null,
        coordinator: null,
        favorites: [favoritePair],
        projectFavorites: { '/work/alpha': 'selection' },
      },
      projects: PROJECTS.projects.map((p) =>
        p.name === 'alpha'
          ? {
              ...p,
              rounds: [],
              favoriteUsage: [
                {
                  favorite: { ...favoritePair, id: 'archived', name: 'Prior' },
                  sessions: 3,
                  missing: 1,
                  changed: 0,
                  coordinator: 70,
                  worker: 35,
                  input: 100,
                  cached: 30,
                  output: 5,
                  total: 105,
                },
              ],
            }
          : p,
      ),
    }),
  });
  const { user } = open('/workspace', OWNER);
  const alpha = within(await screen.findByRole('region', { name: 'Alpha' }));
  await user.click(alpha.getByRole('button', { name: 'Novi krug' }));
  expect(
    screen.getByRole<HTMLButtonElement>('button', { name: 'Otvori koordinatora' }).disabled,
  ).toBe(true);
  await user.click(alpha.getByRole('button', { name: 'Povijest krugova' }));
  const table = within(await screen.findByRole('table', { name: 'Tokeni po favoritu' }));
  table.getByText('Prior');
  table.getByText('105');
  table.getByText(/Sesije bez očitanja · 1/);
});

test('all-Astra follows the chosen coordinator and sends a worker selection only for this round', async () => {
  const asked: Asked[] = [];
  const pair = { engine: 'codex', model: 'gpt-6.3-astra' };
  const astra = {
    engine: pair.engine,
    value: pair.model,
    name: 'GPT-6.3 Astra',
    resolved: pair.model,
    standard: true,
  };
  served({
    ...commanded(asked),
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      roundWorkers: true,
      engines: [CLAUDE, CODEX],
      models: [...OFFERED, astra],
    }),
  });
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  await user.click(within(alpha).getByRole('button', { name: 'Novi krug' }));
  const form = within(screen.getByRole('region', { name: 'Novi krug' }));
  await user.click(form.getByRole('button', { name: 'Izvođači: Odabire koordinator' }));
  await user.click(screen.getByRole('menuitemradio', { name: 'Isti model kao koordinator' }));
  await user.click(form.getByRole('button', { name: 'Koordinator: Opus 5.5' }));
  screen.getByRole('menuitem', { name: 'Codex' }).focus();
  await user.keyboard('{ArrowRight}');
  (await screen.findByRole('menuitemradio', { name: 'GPT-6.3 Astra' })).focus();
  await user.keyboard('{Enter}');
  await form.findByRole('button', { name: 'Koordinator: Codex · GPT-6.3 Astra' });
  await user.click(form.getByRole('button', { name: 'Otvori koordinatora' }));
  await waitFor(() =>
    expect(asked).toEqual([
      { kind: 'chat', folder: '/work/alpha', text: 'nastavi', ...pair, worker: pair },
    ]),
  );
  await user.click(within(alpha).getByRole('button', { name: 'Novi chat' }));
  const chat = within(screen.getByRole('region', { name: 'Novi chat' }));
  expect(chat.queryByRole('button', { name: /^Izvođači/ })).toBeNull();
  chat.getByRole('button', { name: 'Model: Opus 5.5' });
});

test('with only Codex signed in a round can choose a different worker model', async () => {
  const asked: Asked[] = [];
  served({
    ...commanded(asked),
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      roundWorkers: true,
      engines: [CODEX],
      models: [
        TWO_ENGINES.models[1],
        { engine: 'codex', value: 'gpt-b', name: 'GPT B', resolved: 'gpt-b' },
      ],
    }),
  });
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  await user.click(within(alpha).getByRole('button', { name: 'Novi krug' }));
  const form = within(screen.getByRole('region', { name: 'Novi krug' }));
  await user.click(form.getByRole('button', { name: 'Izvođači: Odabire koordinator' }));
  await user.click(screen.getByRole('menuitemradio', { name: 'GPT B' }));
  await user.click(form.getByRole('button', { name: 'Otvori koordinatora' }));
  await waitFor(() =>
    expect(asked).toEqual([
      {
        kind: 'chat',
        folder: '/work/alpha',
        text: 'nastavi',
        engine: 'codex',
        model: 'gpt-a',
        worker: { engine: 'codex', model: 'gpt-b' },
      },
    ]),
  );
});

test('round history shows the role, selected and confirmed models and failed starts separately', async () => {
  const entry = {
    created: AT,
    updated: AT,
    started: AT,
    role: 'coordinator',
    index: null,
    session: 'lead',
    engine: 'codex',
    model: 'gpt-a',
    observedModel: 'gpt-a-stable',
    status: 'done',
    error: null,
  };
  const failed = {
    ...entry,
    role: 'worker',
    index: 0,
    session: null,
    started: null,
    model: 'gpt-b',
    observedModel: null,
    status: 'failed',
    error: 'model_unconfirmed',
  };
  served({
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      roundWorkers: true,
      ...TWO_ENGINES,
      projects: PROJECTS.projects.map((p) =>
        p.name !== 'alpha'
          ? p
          : {
              ...p,
              rounds: [{ ...ROUND, assignments: [entry, failed] }],
              roundHistory: [
                {
                  id: 'alpha-20261111-0900',
                  title: 'Provjera',
                  closed: AT,
                  assignments: [
                    {
                      ...entry,
                      observedModel: 'confirmed-after-switch',
                      models: [
                        { at: AT, model: entry.model, observedModel: entry.observedModel },
                        {
                          at: AT,
                          model: 'gpt-c',
                          observedModel: 'confirmed-after-switch',
                          effort: 'max',
                        },
                      ],
                    },
                  ],
                },
              ],
            },
      ),
    }),
  });
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  await within(alpha).findByText(/Izvođač 1 · codex · gpt-b · Pogon nije potvrdio/);
  await user.click(within(alpha).getByRole('button', { name: 'Povijest krugova' }));
  const dialog = within(await screen.findByRole('dialog'));
  dialog.getByText('Izvođač 1');
  dialog.getByText('Nepotvrđeno');
  dialog.getByText('Pogon nije potvrdio traženi model.');
  dialog.getByText('alpha-20261111-0900');
  expect(dialog.getAllByText('gpt-a-stable')).toHaveLength(2);
  dialog.getByText('gpt-b');
  dialog.getByText('confirmed-after-switch');
  dialog.getByText(/· max$/);
});

test('a chat goes on in a new one on the model chosen from its menu, each linking to the other', async () => {
  const asked: Asked[] = [];
  let handed = false;
  const [alpha] = PROJECTS.projects.slice(1);
  served({
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      ...TWO_ENGINES,
      projects: handed
        ? [
            PROJECTS.projects[0],
            {
              ...alpha,
              chats: [
                { ...CHAT, id: 'next', title: 'Nastavak izvoza', at: AT, open: true },
                ...alpha.chats,
              ],
            },
          ]
        : PROJECTS.projects,
    }),
    'GET /api/workspace/commands': () => ({
      commands: handed ? [{ ...COMMAND, id: 1, kind: 'chat', state: 'done', session: 'next' }] : [],
    }),
    'POST /api/workspace/commands': async (request: Request) => {
      asked.push((await request.json()) as Asked);
      handed = true;
      return { ...COMMAND, id: 1, kind: 'chat', state: 'sent' };
    },
    'GET /api/workspace/chats/:session': (_request, { session }) => ({
      id: session,
      title: session === 'free' ? 'Popravak izvoza' : 'Nastavak izvoza',
      state: session === 'free' ? 'closed' : 'idle',
      waitingFor: null,
      said: [],
      earlier: null,
      from: session === 'next' ? { id: 'free', title: 'Popravak izvoza', engine: 'claude' } : null,
      to: session === 'free' ? { id: 'next', title: 'Nastavak izvoza', engine: 'codex' } : null,
    }),
  });
  const { user } = open('/workspace', OWNER);
  const project = await screen.findByRole('region', { name: 'Alpha' });
  fireEvent.contextMenu(within(project).getByRole('button', { name: /Nova tablica/ }));
  (await screen.findByRole('menuitem', { name: 'Nastavi na…' })).focus();
  await user.keyboard('{ArrowRight}');
  (await screen.findByRole('menuitem', { name: 'Codex' })).focus();
  await user.keyboard('{ArrowRight}');
  await user.click(await screen.findByRole('menuitem', { name: 'GPT A' }));
  await waitFor(() =>
    expect(asked).toEqual([{ kind: 'chat', from: 'busy', engine: 'codex', model: 'gpt-a' }]),
  );
  await user.click(
    await screen.findByRole('button', { name: 'Nastavak razgovora „Popravak izvoza”' }),
  );
  await screen.findByRole('button', { name: 'Nastavljeno u „Nastavak izvoza”' });
});

test('a chat at work is not handed over', async () => {
  served({ 'GET /api/workspace/projects': () => ({ ...PROJECTS, ...TWO_ENGINES }) });
  open('/workspace', OWNER);
  const round = await screen.findByRole('region', { name: /^Krug / });
  fireEvent.contextMenu(within(round).getByRole('button', { name: /Kod → Krugovi/ }));
  const handOver = await screen.findByRole('menuitem', { name: 'Nastavi na…' });
  expect(handOver.getAttribute('aria-disabled')).toBe('true');
});

test('the side bar shows alike the limits of each engine signed in whose owner did not hide them', async () => {
  const usage = {
    at: AT,
    windows: [{ kind: 'week', name: null, percent: 20, resets: '2026-11-15T21:00:00Z' }],
    credits: null,
    error: null,
  };
  served({
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      engines: [
        { ...CLAUDE, usage },
        { ...CODEX, usage },
        { ...CODEX, name: 'antigravity', title: 'Antigravity', vendor: 'Google', usage },
        { ...CODEX, name: 'other', vendor: 'Other', signedIn: false, usage },
      ],
      hidden: ['antigravity'],
    }),
  });
  open('/workspace', OWNER);
  const anthropic = await screen.findByRole('region', { name: 'Anthropic' });
  const openai = screen.getByRole('region', { name: 'OpenAI' });
  expect(screen.queryByRole('region', { name: 'Google' })).toBeNull();
  expect(screen.queryByRole('region', { name: 'Other' })).toBeNull();
  expect(within(anthropic).getByRole('meter', { name: 'Tjedno' }).className).toBe(
    within(openai).getByRole('meter', { name: 'Tjedno' }).className,
  );
  expect(screen.queryByRole('button', { name: 'Prijava' })).toBeNull();
});

test('a started round is offered neither to start again nor to consolidate while it works', async () => {
  const started = { ...ROUND, started: '2026-11-11T13:29:00Z' };
  served({
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [{ ...PROJECTS.projects[1], chats: [], rounds: [started] }],
    }),
  });
  open('/workspace', OWNER);
  const round = await screen.findByRole('region', { name: /^Krug / });
  within(round).getByRole('button', { name: /Kod → Krugovi/ });
  expect(within(round).queryByRole('button', { name: 'Objedini' })).toBeNull();
  expect(within(round).queryByRole('button', { name: /^Pokreni chatove/ })).toBeNull();
});

test('a code block and a whole answer are copied from the conversation', async () => {
  const command = 'cd /mnt/docker/workspace && docker compose up -d';
  served({
    'GET /api/workspace/chats/:session': (_request, { session }) => ({
      id: session,
      title: null,
      state: 'idle',
      waitingFor: null,
      said: [{ role: 'assistant', text: `Zalijepi:\n\n\`\`\`sh\n${command}\n\`\`\``, at: AT }],
    }),
  });
  const { user } = open('/workspace', OWNER);
  const chat = await screen.findByRole('region', { name: 'Razgovor' });
  const block = (await within(chat).findByText(command)).closest('pre')?.parentElement
    ?.parentElement as HTMLElement;
  await user.click(within(block).getByRole('button', { name: 'Kopiraj' }));
  expect(await navigator.clipboard.readText()).toBe(command);
  within(block).getByRole('button', { name: 'Kopirano' });
  const answer = within(chat).getAllByRole('button', { name: 'Kopiraj' });
  await user.click(answer[answer.length - 1]);
  expect(await navigator.clipboard.readText()).toBe(`Zalijepi:\n\n\`\`\`sh\n${command}\n\`\`\``);
});

test("a chat's earlier turns are read on from where its page begins, its latest question pinned atop", async () => {
  const read: string[] = [];
  served({
    'GET /api/workspace/chats/:session': (request, { session }) => {
      const asked = new URL(request.url).search;
      read.push(asked);
      const said =
        asked === '?before=700'
          ? [
              { role: 'user', text: 'prvo pitanje', at: AT },
              { role: 'assistant', text: 'Prvi odgovor.', at: AT },
            ]
          : session === 'lead'
            ? SAID
            : [];
      return {
        id: session,
        title: null,
        state: 'idle',
        waitingFor: null,
        said,
        earlier: asked === '?before=700' ? null : 700,
      };
    },
  });
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.textContent === 'nastavi: tablice' ? 60 : 0;
  });
  const { user } = open('/workspace', OWNER);
  const chat = await screen.findByRole('region', { name: 'Razgovor' });
  const latest = await within(chat).findByText('nastavi: tablice');
  expect(latest.closest('li')?.className).toContain('sticky');
  expect(latest.className).toContain('line-clamp-1');
  expect(latest.closest('li')?.querySelector('time')?.getAttribute('dateTime')).toBe(AT);
  await user.click(latest);
  expect(latest.className).not.toContain('line-clamp-1');
  await user.click(within(chat).getByRole('button', { name: 'Sažmi' }));
  expect(latest.className).toContain('line-clamp-1');
  expect(within(chat).getByRole('button', { name: 'Proširi' }).getAttribute('aria-expanded')).toBe(
    'false',
  );
  await user.click(within(chat).getByRole('button', { name: 'Ranije' }));
  const first = await within(chat).findByText('prvo pitanje');
  expect(first.closest('li')?.className).not.toContain('sticky');
  within(chat).getByText('Prvi odgovor.');
  within(chat).getByText('Krug je otvoren.');
  await waitFor(() => expect(read).toContain('?from=700'));
  expect(within(chat).queryByRole('button', { name: 'Ranije' })).toBeNull();
});

test('the latest coordinator is read here, a message going to its panel by Enter', async () => {
  const touch = globalThis.matchMedia;
  onTestFinished(() => void (globalThis.matchMedia = touch));
  vi.spyOn(globalThis, 'matchMedia').mockImplementation((query) =>
    query === '(pointer: fine)' ? Object.assign(touch(query), { matches: true }) : touch(query),
  );
  const asked: Asked[] = [];
  served(commanded(asked));
  const { user } = open('/workspace', OWNER);
  const chat = await screen.findByRole('region', { name: 'Razgovor' });
  await within(chat).findByText('Dijelim krug na dva chata.');
  within(chat).getByText('nastavi: tablice');
  within(chat).getByText('Krug je otvoren.');
  within(chat).getByText('Alati: 2');
  const field = within(chat).getByRole('textbox', { name: 'Poruka chatu' });
  await user.type(field, 'objedini kad budu gotovi');
  await user.keyboard('{Shift>}{Enter}{/Shift}');
  expect(field).toHaveProperty('value', 'objedini kad budu gotovi\n');
  await user.keyboard('{Enter}');
  await user.click(within(chat).getByRole('button', { name: 'Catchup' }));
  await waitFor(() =>
    expect(asked).toEqual([
      { kind: 'say', session: 'lead', text: 'objedini kad budu gotovi' },
      { kind: 'say', session: 'lead', text: 'catchup' },
    ]),
  );
  await waitFor(() => expect(field).toHaveProperty('value', ''));
});

test('typing a reply leaves the Markdown of earlier answers alone', async () => {
  const renders = vi.mocked(Markdown).mockClear();
  served();
  const { settled } = open('/workspace', OWNER);
  await screen.findByText('Krug je otvoren.');
  await settled();
  expect(renders).toHaveBeenCalled();
  renders.mockClear();
  const field = screen.getByRole('textbox', { name: 'Poruka chatu' });
  fireEvent.change(field, { target: { value: 'nastavi' } });
  expect(field).toHaveProperty('value', 'nastavi');
  expect(renders).not.toHaveBeenCalled();
});

test("the agent's words read as Markdown and what the harness told it as a line of its own", async () => {
  served({
    'GET /api/workspace/chats/:session': (_request, { session }) => ({
      id: session,
      title: null,
      state: 'idle',
      waitingFor: null,
      said: [
        { role: 'harness', kind: 'peer', text: 'alpha-de', at: AT },
        { role: 'harness', kind: 'task', text: 'Background command "gate" completed', at: AT },
        {
          role: 'assistant',
          text: 'Krug je **zelen**.\n\n- `check.sh` prošao\n- <b>bez</b> HTML-a\n\n| a | b |\n|---|---|\n| 1 | 2 |',
          at: AT,
        },
      ],
    }),
  });
  open('/workspace', OWNER);
  const chat = await screen.findByRole('region', { name: 'Razgovor' });
  await within(chat).findByText('Poruka od sesije alpha-de');
  within(chat).getByText('Pozadinski zadatak: Background command "gate" completed');
  expect(within(chat).getByText('zelen').tagName).toBe('STRONG');
  expect(within(chat).getByText('check.sh').tagName).toBe('CODE');
  expect(
    within(chat)
      .getAllByRole('listitem')
      .some((item) => item.closest('ul')),
  ).toBe(true);
  within(chat).getByRole('table');
  expect(chat.querySelector('b')).toBeNull();
});

test('a chat waiting on its owner is answered Yes or No atop the list', async () => {
  const asked: Asked[] = [];
  served(commanded(asked));
  const { user } = open('/workspace', OWNER);
  const waiting = await screen.findByRole('region', { name: 'Čeka vas' });
  within(waiting).getByText('input needed');
  await user.click(within(waiting).getByRole('button', { name: 'Da' }));
  await user.click(within(waiting).getByRole('button', { name: 'Ne' }));
  await waitFor(() =>
    expect(asked).toEqual([
      { kind: 'answer', session: 'two', text: 'yes' },
      { kind: 'answer', session: 'two', text: 'no' },
    ]),
  );
});

const ASKED = [
  {
    question: 'Pushati [sada](https://example.org/p/1)?',
    header: 'Push',
    options: [
      { label: 'Pushaj', description: 'Cijeli tok do produkcije' },
      { label: 'Samo commit', description: '' },
    ],
    multiSelect: false,
  },
  {
    question: 'Što još?',
    header: 'Dodaci',
    options: [
      { label: 'Pomoć', description: '' },
      { label: 'Plan', description: '' },
    ],
    multiSelect: true,
  },
];

test('a chat asking questions is marked atop the list and answered one question at a time in it', async () => {
  const asked: Asked[] = [];
  const [general, alpha] = PROJECTS.projects;
  const questioned = {
    ...ROUND,
    chats: ROUND.chats.map((chat) =>
      chat.id === 'two' ? { ...chat, waitingFor: 'AskUserQuestion', questions: ASKED } : chat,
    ),
  };
  served({
    ...commanded(asked),
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [general, { ...alpha, rounds: [questioned] }],
    }),
  });
  const { user } = open('/workspace', OWNER);
  const waiting = await screen.findByRole('region', { name: 'Čeka vas' });
  expect(within(waiting).queryByRole('button', { name: 'Da' })).toBeNull();
  await user.click(within(waiting).getByRole('button', { name: 'Pitanja za vas: 2' }));
  const chat = screen.getByRole('region', { name: 'Razgovor' });
  const send = await within(chat).findByRole('button', { name: 'Pošalji odgovore' });
  expect(send).toHaveProperty('disabled', true);
  const push = within(chat).getByRole('group', { name: /Pushati sada\?/ });
  expect(within(push).getByRole('link', { name: 'sada' }).getAttribute('href')).toBe(
    'https://example.org/p/1',
  );
  await user.click(within(push).getByRole('button', { name: /Samo commit/ }));
  await user.click(within(push).getByRole('button', { name: /Pushaj/ }));
  expect(
    within(push)
      .getByRole('button', { name: /Samo commit/ })
      .getAttribute('aria-pressed'),
  ).toBe('false');
  expect(send).toHaveProperty('disabled', true);
  const more = within(chat).getByRole('group', { name: /Što još\?/ });
  await user.click(within(more).getByRole('button', { name: 'Pomoć' }));
  await user.click(within(more).getByRole('button', { name: 'Plan' }));
  await user.click(send);
  await waitFor(() =>
    expect(asked).toEqual([
      {
        kind: 'answer',
        session: 'two',
        text: JSON.stringify({
          'Pushati [sada](https://example.org/p/1)?': 'Pushaj',
          'Što još?': 'Pomoć, Plan',
        }),
      },
    ]),
  );
});

test('a question the engine leaves optional may go unanswered', async () => {
  const asked: Asked[] = [];
  const [general, alpha] = PROJECTS.projects;
  const questioned = {
    ...ROUND,
    chats: ROUND.chats.map((chat) =>
      chat.id === 'two'
        ? {
            ...chat,
            waitingFor: 'AskUserQuestion',
            questions: [ASKED[0], { ...ASKED[1], optional: true }],
          }
        : chat,
    ),
  };
  served({
    ...commanded(asked),
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [general, { ...alpha, rounds: [questioned] }],
    }),
  });
  const { user } = open('/workspace?chat=two', OWNER);
  const chat = await screen.findByRole('region', { name: 'Razgovor' });
  const send = await within(chat).findByRole('button', { name: 'Pošalji odgovore' });
  expect(send).toHaveProperty('disabled', true);
  const push = within(chat).getByRole('group', { name: /Pushati sada\?/ });
  await user.click(within(push).getByRole('button', { name: /Pushaj/ }));
  await user.click(send);
  await waitFor(() =>
    expect(asked).toEqual([
      {
        kind: 'answer',
        session: 'two',
        text: JSON.stringify({ 'Pushati [sada](https://example.org/p/1)?': 'Pushaj' }),
      },
    ]),
  );
});

test("the terminal is the open chat's project's", async () => {
  const [general, alpha] = PROJECTS.projects;
  served({
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [
        {
          ...general,
          chats: [{ ...CHAT, id: 'home', title: 'Kućni poslovi', at: AT, open: true }],
        },
        alpha,
      ],
    }),
  });
  const { user } = open('/workspace?chat=busy', OWNER);
  const inAlpha = await screen.findByRole('region', { name: 'Alpha' });
  await user.click(within(inAlpha).getByRole('button', { name: 'Otvori terminal' }));
  await screen.findByText('Terminal: Alpha');
  const inGeneral = screen.getByRole('region', { name: 'Općenito' });
  await user.click(within(inGeneral).getByRole('button', { name: /Kućni poslovi/ }));
  await user.click(screen.getByRole('button', { name: 'Terminal' }));
  await screen.findByText('Terminal: Općenito');
  expect(screen.queryByText('Terminal: Alpha')).toBeNull();
});

test('a notification of a waiting chat opens that chat', async () => {
  served();
  open('/workspace?chat=two', OWNER);
  const chat = await screen.findByRole('region', { name: 'Razgovor' });
  await within(chat).findByRole('heading', { name: /Grupe u panelu/ });
});

test('what was asked of a chat stands at its foot until it is carried out', async () => {
  served({
    'GET /api/workspace/commands': () => ({
      commands: [
        {
          ...COMMAND,
          id: 2,
          kind: 'consolidate',
          round: ROUND.id,
          session: 'lead',
          text: 'objedini sam od sebe',
          auto: true,
          state: 'taken',
        },
        { ...COMMAND, id: 1, kind: 'say', session: 'lead', text: 'hej', state: 'sent' },
      ],
    }),
  });
  open('/workspace', OWNER);
  const chat = await screen.findByRole('region', { name: 'Razgovor' });
  within(await within(chat).findByText(/^hej/)).getByRole('img', { name: 'Poslano' });
  within(within(chat).getByText(/^objedini sam od sebe/)).getByRole('img', { name: 'Preuzeto' });
});

test('words sent to a working chat stay in the conversation until it reads them', async () => {
  served({
    'GET /api/workspace/commands': () => ({
      commands: [
        {
          ...COMMAND,
          id: 4,
          kind: 'say',
          session: 'lead',
          text: 'prije stranice',
          state: 'done',
          created_at: '2026-11-11T13:00:00Z',
        },
        {
          ...COMMAND,
          id: 3,
          kind: 'say',
          session: 'lead',
          text: 'pogledaj i ovo',
          images: 1,
          state: 'done',
        },
        {
          ...COMMAND,
          id: 2,
          kind: 'say',
          session: 'lead',
          text: 'nastavi: tablice',
          state: 'done',
        },
        { ...COMMAND, id: 1, kind: 'rename', session: 'lead', text: 'Tablice', state: 'done' },
      ],
    }),
  });
  open('/workspace', OWNER);
  const chat = await screen.findByRole('region', { name: 'Razgovor' });
  const unread = (await within(chat).findByText(/^pogledaj i ovo/)).closest('li')!;
  within(unread).getByRole('img', { name: 'Čeka da je agent pročita' });
  within(unread).getByText('Slika: 1');
  expect(within(chat).getAllByText(/^nastavi: tablice/)).toHaveLength(1);
  expect(within(chat).queryByText(/Tablice/)).toBeNull();
  expect(within(chat).queryByText(/prije stranice/)).toBeNull();
  expect(within(chat).getAllByRole('img', { name: 'Čeka da je agent pročita' })).toHaveLength(1);
});

test('a later user turn retires old delivery notices but keeps the queue and fresh failures', async () => {
  const old = '2026-11-11T13:28:00Z';
  const message = { ...COMMAND, kind: 'say', session: 'lead', created_at: old, changed_at: old };
  const failure = { ...message, state: 'failed', error: 'not_installed' };
  served({
    'GET /api/workspace/commands': () => ({
      commands: [
        { ...failure, id: 4, text: 'nova greška', changed_at: AT },
        { ...message, id: 3, text: 'još čeka', state: 'waiting' },
        { ...message, id: 2, text: 'stari ispis', state: 'done' },
        { ...failure, id: 1, text: 'stara greška' },
      ],
    }),
  });
  open('/workspace', OWNER);
  const chat = within(await screen.findByRole('region', { name: 'Razgovor' }));
  await chat.findByText('Krug je otvoren.');
  await chat.findByText(/^još čeka/);
  chat.getByRole('img', { name: 'Pogon nije instaliran u radnom prostoru.' });
  expect(chat.queryByText(/^stari ispis|^stara greška/)).toBeNull();
});

test('a lost turn from before the page read leaves words sent since it as read', async () => {
  served({
    'GET /api/workspace/chats/:session': (_request, { session }) => ({
      id: session,
      title: null,
      state: 'idle',
      waitingFor: null,
      said:
        session === 'lead'
          ? [{ role: 'tool', text: 'Bash tests', at: '2026-11-11T12:00:00Z', lost: true }, ...SAID]
          : [],
    }),
    'GET /api/workspace/commands': () => ({
      commands: [
        {
          ...COMMAND,
          id: 4,
          kind: 'say',
          session: 'lead',
          text: 'što sad radiš',
          state: 'done',
          created_at: '2026-11-11T12:30:00Z',
        },
      ],
    }),
  });
  open('/workspace', OWNER);
  const chat = await screen.findByRole('region', { name: 'Razgovor' });
  await within(chat).findByText('Krug je otvoren.');
  expect(within(chat).queryByText(/što sad radiš/)).toBeNull();
});

test('words the chat has not read are withdrawn into the field, or say it read them', async () => {
  const asked: Asked[] = [];
  let commands: Asked[] = [
    { ...COMMAND, id: 6, kind: 'say', session: 'lead', text: 'prvi dio', state: 'done' },
    { ...COMMAND, id: 5, kind: 'say', session: 'lead', text: 'već pročitano', state: 'done' },
  ];
  served({
    'GET /api/workspace/commands': () => ({ commands }),
    'POST /api/workspace/commands': async (request) => {
      const given = (await request.json()) as Asked;
      asked.push(given);
      const withdrawn = given.text === '6';
      if (withdrawn)
        commands = commands.map((each) =>
          each.id === 6 ? { ...each, state: 'failed', error: 'cancelled' } : each,
        );
      return {
        ...COMMAND,
        ...given,
        id: 9,
        state: withdrawn ? 'done' : 'failed',
        error: withdrawn ? null : 'already_read',
      };
    },
  });
  const { user } = open('/workspace', OWNER);
  const chat = await screen.findByRole('region', { name: 'Razgovor' });
  const field = within(chat).getByRole<HTMLTextAreaElement>('textbox');
  await user.type(field, 'i ovo');
  const first = (await within(chat).findByText(/^prvi dio/)).closest('li')!;
  await user.click(within(first).getByRole('button', { name: 'Povuci poruku' }));
  await waitFor(() => expect(field.value).toBe('prvi dio\n\ni ovo'));
  expect(asked).toEqual([{ kind: 'cancel', text: '6' }]);
  await waitFor(() =>
    expect(within(chat).getAllByRole('button', { name: 'Povuci poruku' })).toHaveLength(1),
  );
  const read = within(chat)
    .getByText(/^već pročitano/)
    .closest('li')!;
  await user.click(within(read).getByRole('button', { name: 'Povuci poruku' }));
  await within(read).findByRole('img', { name: 'Agent je poruku već pročitao.' });
  expect(field.value).toBe('prvi dio\n\ni ovo');
});

test('an archive that fails says why under its chat', async () => {
  const asked: Asked[] = [];
  served({
    ...commanded(asked),
    'GET /api/workspace/commands': () => ({
      commands: asked.map((given, at) => ({
        ...COMMAND,
        ...given,
        id: at + 1,
        state: 'failed',
        error: 'not_ended',
      })),
    }),
  });
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  fireEvent.contextMenu(within(alpha).getByRole('button', { name: /Nova tablica/ }));
  await user.click(await screen.findByRole('menuitem', { name: 'Arhiviraj' }));
  await within(alpha).findByText('Radni prostor nije zaustavio chat.');
});

test('a chat in use is archived from its menu', async () => {
  const asked: Asked[] = [];
  served(commanded(asked));
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  fireEvent.contextMenu(within(alpha).getByRole('button', { name: /Nova tablica/ }));
  await user.click(await screen.findByRole('menuitem', { name: 'Arhiviraj' }));
  await waitFor(() => expect(asked).toEqual([{ kind: 'archive', session: 'busy' }]));
});

test("a project's chats are chosen as every list's rows, an open round's only by its coordinator, and those chosen archived from the bar", async () => {
  const asked: Asked[] = [];
  served(commanded(asked));
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  await user.keyboard('{Control>}');
  await user.click(within(alpha).getByRole('button', { name: /Nova tablica/ }));
  await user.keyboard('{/Control}');
  await within(alpha).findByText('Odabrano: 1');
  await user.click(within(alpha).getByRole('button', { name: /Kod → Krugovi/ }));
  await within(alpha).findByText('Odabrano: 1');
  const round = within(alpha).getByRole('region', { name: 'Krug Plan kruga' });
  const boxes = within(round).getAllByRole('checkbox');
  expect(boxes.map((box) => (box as HTMLInputElement).disabled)).toEqual([false, true, true]);
  await user.click(boxes[0]);
  await within(alpha).findByText('Odabrano: 2');
  await user.click(within(alpha).getByRole('button', { name: 'Arhiviraj' }));
  await waitFor(() =>
    expect(asked).toEqual([
      { kind: 'archive', session: 'lead' },
      { kind: 'archive', session: 'busy' },
    ]),
  );
  expect(within(alpha).queryByText(/^Odabrano/)).toBeNull();
});

test('a choice begun in one project ends the one under way in another', async () => {
  const beta = {
    ...PROJECTS.projects[1],
    name: 'beta',
    path: '/work/beta',
    plan: null,
    chats: [{ ...CHAT, id: 'far', title: 'Drugi projekt', at: '2026-11-08T09:00:00Z', open: true }],
    rounds: [],
  };
  served({
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [...PROJECTS.projects, beta],
    }),
  });
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  const other = await screen.findByRole('region', { name: 'Beta' });
  await user.keyboard('{Control>}');
  await user.click(within(alpha).getByRole('button', { name: /Nova tablica/ }));
  await within(alpha).findByText('Odabrano: 1');
  await user.click(within(other).getByRole('button', { name: /Drugi projekt/ }));
  await user.keyboard('{/Control}');
  await within(other).findByText('Odabrano: 1');
  await waitFor(() => expect(within(alpha).queryByText(/^Odabrano/)).toBeNull());
});

test('a closed chat is archived from its menu too', async () => {
  const asked: Asked[] = [];
  served(commanded(asked));
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  await user.click(within(alpha).getByRole('button', { name: /Alpha/, expanded: false }));
  fireEvent.contextMenu(within(alpha).getByRole('button', { name: /Popravak izvoza/ }));
  await user.click(await screen.findByRole('menuitem', { name: 'Arhiviraj' }));
  await waitFor(() => expect(asked).toEqual([{ kind: 'archive', session: 'free' }]));
});

test('a chat in use is closed from its menu and stays on the list', async () => {
  const asked: Asked[] = [];
  served(commanded(asked));
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  fireEvent.contextMenu(within(alpha).getByRole('button', { name: /Nova tablica/ }));
  await user.click(await screen.findByRole('menuitem', { name: 'Zatvori' }));
  await waitFor(() => expect(asked).toEqual([{ kind: 'close', session: 'busy' }]));
});

test('a chat is renamed from its menu', async () => {
  const asked: Asked[] = [];
  served(commanded(asked));
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  fireEvent.contextMenu(within(alpha).getByRole('button', { name: /Nova tablica/ }));
  await user.click(await screen.findByRole('menuitem', { name: 'Preimenuj' }));
  const dialog = await screen.findByRole('dialog', { name: 'Preimenuj' });
  const name = within(dialog).getByRole('textbox');
  expect(within(dialog).getByRole('button', { name: 'Spremi' })).toHaveProperty('disabled', true);
  await user.clear(name);
  await user.type(name, 'Tablice za izvoz');
  await user.click(within(dialog).getByRole('button', { name: 'Spremi' }));
  await waitFor(() =>
    expect(asked).toEqual([{ kind: 'rename', session: 'busy', text: 'Tablice za izvoz' }]),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

const MEMORY_PROPOSAL = {
  id: 7,
  store: '-work-alpha',
  file: 'project_a.md',
  source: 'mechanical',
  kind: 'state',
  reason: null,
  session: null,
  state: 'open',
  removes: false,
  creates: false,
  created_at: '2026-11-12T12:00:00+00:00',
  decided_at: null,
  diff: [
    { op: '-', text: 'S1 na devu necommitano' },
    { op: '+', text: 'S1 commitano `abc1234`' },
  ],
};

function memory(
  proposals: (typeof MEMORY_PROPOSAL)[],
  history: unknown[] = [],
  advice: unknown[] = [],
) {
  return {
    root: '/work',
    stores: [
      {
        store: '-work-alpha',
        folder: '/work/alpha',
        files: 12,
        bytes: 9000,
        index: { lines: 210, bytes: 8000, tokens: 2000, cut: 10 },
        findings: [{ file: 'project_b.md', kind: 'orphan', detail: '' }],
        proposals: proposals.length,
        unanalysed: 3,
      },
    ],
    advice,
    proposals,
    history,
    nightly: false,
  };
}

test('proposals for the memory wait atop the list and are accepted on the Memory tab', async () => {
  const asked: string[] = [];
  let pending = [MEMORY_PROPOSAL];
  served({
    'GET /api/memory/waiting': () => ({ count: pending.length }),
    'GET /api/memory': () =>
      memory(
        pending,
        pending.length
          ? []
          : [{ ...MEMORY_PROPOSAL, state: 'applied', decided_at: MEMORY_PROPOSAL.created_at }],
      ),
    'POST /api/memory/proposals/:id': async (request, { id }) => {
      asked.push(`${id} ${((await request.json()) as { text: string }).text}`);
      pending = [];
      return { ...MEMORY_PROPOSAL, state: 'applied' };
    },
    'POST /api/memory/proposals/:id/revert': (_request, { id }) => {
      asked.push(`${id} revert`);
      return { ...MEMORY_PROPOSAL, state: 'reverted' };
    },
  });
  const { user } = open('/workspace', OWNER);
  await user.click(await screen.findByRole('button', { name: /^Memorija\s*1$/ }));
  const proposals = await screen.findByRole('region', { name: 'Prijedlozi za memoriju' });
  within(proposals).getByText('S1 commitano `abc1234`');
  const stores = screen.getByRole('region', { name: 'Spremišta' });
  within(stores).getByText('Alpha');
  await user.click(within(proposals).getByRole('button', { name: 'Prihvati' }));
  await waitFor(() => expect(asked).toEqual(['7 yes']));
  await within(proposals).findByText('Nema prijedloga.');
  const history = screen.getByRole('region', { name: 'Povijest' });
  await user.click(within(history).getByRole('button', { name: 'Vrati' }));
  await waitFor(() => expect(asked).toEqual(['7 yes', '7 revert']));
  await screen.findByRole('button', { name: 'Memorija' });
});

test('the owner writes a record of the memory through the one form', async () => {
  const sent: Asked[] = [];
  let records: Asked[] = [];
  served({
    'GET /api/memory': () => memory([]),
    'GET /api/memory/scopes': () => ({
      scopes: [
        GENERAL_SCOPE,
        { ...GENERAL_SCOPE, key: 'alpha', kind: 'project', folder: '/work/alpha' },
      ],
    }),
    'GET /api/memory/records': (request) => ({
      records: new URL(request.url).searchParams.get('scope') === 'alpha' ? records : [],
    }),
    'POST /api/memory/records': async (request) => {
      const given = (await request.json()) as Asked;
      sent.push(given);
      records = [
        {
          ...given,
          id: 1,
          priority: 0,
          held: false,
          whole: false,
          use: { served: 0, fetched: 0, last: null },
        },
        {
          ...given,
          id: 2,
          name: 'vrata',
          hook: 'Push čeka vrata.',
          priority: 0,
          held: false,
          whole: false,
          use: { served: 2, fetched: 1, last: '2026-11-30' },
        },
      ];
      return records[0];
    },
  });
  const { user } = open('/workspace', OWNER);
  await user.click(await screen.findByRole('button', { name: /^Memorija/ }));
  const region = await screen.findByRole('region', { name: 'Zapisi' });
  await user.selectOptions(await within(region).findByLabelText('Opseg'), 'alpha');
  await within(region).findByText('U ovom opsegu nema zapisa.');
  await user.click(within(region).getByRole('button', { name: 'Novi zapis' }));
  const dialog = await screen.findByRole('dialog', { name: 'Novi zapis' });
  expect(within(dialog).getByRole('button', { name: 'Izradi' })).toHaveProperty('disabled', true);
  await user.type(within(dialog).getByLabelText('Ime'), 'jezik');
  await user.type(within(dialog).getByLabelText('Sažetak'), 'Odgovaraj na hrvatskom.');
  await user.type(within(dialog).getByLabelText('Zašto'), 'Čitatelji su hrvatski.');
  await user.click(within(dialog).getByRole('button', { name: 'Izradi' }));
  await waitFor(() =>
    expect(sent).toEqual([
      expect.objectContaining({
        scope: 'alpha',
        name: 'jezik',
        grade: 'rule',
        load: 'always',
        hook: 'Odgovaraj na hrvatskom.',
        why: 'Čitatelji su hrvatski.',
        origin: 'owner',
      }),
    ]),
  );
  const fresh = (await within(region).findByText('Odgovaraj na hrvatskom.')).closest('button')!;
  within(fresh).getByText('nikad korišten');
  const used = within(region).getByText('Push čeka vrata.').closest('button')!;
  within(used).getByText(/^3 · 30\. stu/);
  fireEvent.contextMenu(used);
  await user.click(await screen.findByRole('menuitem', { name: 'Uredi' }));
  const record = await screen.findByRole('dialog');
  expect(within(record).getByRole('button', { name: 'Spremi' })).toHaveProperty('disabled', true);
  await user.clear(within(record).getByLabelText('Zašto'));
  expect(within(record).getByRole('button', { name: 'Spremi' })).toHaveProperty('disabled', false);
});

test('a phone keeps the overview and the conversation in the row and the other views in a menu', async () => {
  const wide = globalThis.matchMedia;
  onTestFinished(() => void (globalThis.matchMedia = wide));
  vi.spyOn(globalThis, 'matchMedia').mockImplementation((query) =>
    query.includes('min-width')
      ? Object.assign(wide(query), { matches: Number(query.match(/(\d+)px/)?.[1]) <= 390 })
      : wide(query),
  );
  served({
    'GET /api/memory/waiting': () => ({ count: 1 }),
    'GET /api/memory': () => memory([MEMORY_PROPOSAL], []),
  });
  const { user } = open('/workspace', OWNER);
  await screen.findByRole('button', { name: /^Pregled/ });
  screen.getByRole('button', { name: 'Razgovor' });
  expect(screen.queryByRole('button', { name: /^Memorija/ })).toBeNull();
  await user.click(await screen.findByRole('button', { name: /^Više\s*1$/ }));
  screen.getByRole('menuitemcheckbox', { name: 'Vrijeme rada' });
  screen.getByRole('menuitemcheckbox', { name: 'Potrošnja' });
  await user.click(screen.getByRole('menuitemcheckbox', { name: 'Memorija (1)' }));
  await screen.findByRole('region', { name: 'Prijedlozi za memoriju' });
  screen.getByRole('button', { name: 'Memorija', pressed: true });
});

test('a review groups the proposals, and a group is accepted at once', async () => {
  const asked: string[] = [];
  const other = { ...MEMORY_PROPOSAL, id: 8, file: 'project_b.md', kind: 'link' };
  let pending = [MEMORY_PROPOSAL, other];
  const group = {
    id: 3,
    title: 'Poveznice na preimenovane memorije',
    reason: 'Svaka vodi na memoriju koja postoji.',
    action: 'accept',
    proposals: [8],
  };
  served({
    'GET /api/memory/waiting': () => ({ count: pending.length }),
    'GET /api/memory': () => memory(pending, [], pending.includes(other) ? [group] : []),
    'POST /api/memory/review': () => {
      asked.push('review');
      return { state: 'taken', error: null };
    },
    'POST /api/memory/advice/:id': async (request, { id }) => {
      asked.push(`${id} ${((await request.json()) as { text: string }).text}`);
      pending = [MEMORY_PROPOSAL];
      return { applied: 1, rejected: 0, stale: 0 };
    },
  });
  const { user } = open('/workspace?view=memory', OWNER);
  await user.click(await screen.findByRole('button', { name: 'Analiziraj prijedloge' }));
  await waitFor(() => expect(asked).toEqual(['review']));
  const proposals = screen.getByRole('region', { name: 'Prijedlozi za memoriju' });
  within(proposals).getByText('Preporuka: prihvatiti');
  within(proposals).getByText('Bez preporuke');
  await user.click(within(proposals).getByRole('button', { name: 'Prihvati sve (1)' }));
  await waitFor(() => expect(asked).toEqual(['review', '3 yes']));
  await waitFor(() => expect(within(proposals).queryByText('Bez preporuke')).toBeNull());
  within(proposals).getByText('S1 commitano `abc1234`');
});

test('a notification of a proposal opens the Memory tab', async () => {
  served({
    'GET /api/memory/waiting': () => ({ count: 1 }),
    'GET /api/memory': () => memory([MEMORY_PROPOSAL]),
  });
  open('/workspace?view=memory', OWNER);
  const proposals = await screen.findByRole('region', { name: 'Prijedlozi za memoriju' });
  within(proposals).getByRole('button', { name: 'Odbij' });
});

test('the time worked shows each month by project and the chosen month by day', async () => {
  const asked: (string | null)[] = [];
  const month = (given: string, alpha: number) => ({
    month: given,
    projects: { alpha, '': 1800 },
    total: alpha + 1800,
    wall: alpha,
  });
  served({
    'GET /api/workspace/hours': (request) => {
      const chosen = new URL(request.url).searchParams.get('month');
      asked.push(chosen);
      const shown = chosen ?? '2026-11';
      return {
        months: [month('2026-11', 9000), month('2026-10', 3600)],
        month: shown,
        days: [
          {
            day: `${shown}-12`,
            projects: { alpha: shown === '2026-11' ? 9000 : 3600, '': 1800 },
            total: (shown === '2026-11' ? 9000 : 3600) + 1800,
            wall: shown === '2026-11' ? 9000 : 3600,
          },
        ],
      };
    },
  });
  const { user } = open('/workspace?view=hours', OWNER);
  const months = await screen.findByRole('region', { name: 'Mjesec' });
  within(months).getByRole('row', { name: 'Alpha 2:30' });
  within(months).getByRole('row', { name: 'Općenito 0:30' });
  within(months).getByRole('row', { name: 'Ukupno 3:00' });
  within(months).getByRole('row', { name: 'Bez preklapanja 2:30' });
  const days = screen.getByRole('region', { name: 'Po danima' });
  within(days).getByRole('row', { name: '12. 11. 2:30 0:30 3:00 2:30' });
  await user.selectOptions(within(months).getByRole('combobox'), '2026-10');
  await within(days).findByRole('row', { name: '12. 10. 1:00 0:30 1:30 1:00' });
  expect(asked).toEqual([null, '2026-10']);
});

test('the time sheets are set from the time worked, in a dialog of their own', async () => {
  served({
    'GET /api/workspace/hours': () => ({ months: [], month: null, days: [] }),
    'GET /api/workspace/sheets': () => ({ projects: [], removal: null, sheets: {} }),
  });
  const { user } = open('/workspace?view=hours', OWNER);
  await user.click(await screen.findByRole('button', { name: 'Postavke…' }));
  const dialog = await screen.findByRole('dialog', { name: 'Vrijeme rada' });
  await within(dialog).findByRole('region', { name: 'Upis vremena' });
});

test('a round is set to start on a condition, which stops its chats past a weekly percent', async () => {
  const asked: Asked[] = [];
  served(commanded(asked));
  const { user } = open('/workspace', OWNER);
  const round = await screen.findByRole('region', { name: /^Krug / });
  await user.click(within(round).getByRole('button', { name: 'Pokreni kad…' }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).queryByRole('combobox', { name: 'Ponavljanje' })).toBeNull();
  await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Uvjet' }), 'below');
  await user.click(within(dialog).getByRole('checkbox'));
  await user.click(within(dialog).getByRole('button', { name: 'Postavi' }));
  await waitFor(() =>
    expect(asked).toEqual([
      { kind: 'start', round: ROUND.id, when: { on: 'below', percent: 30, pause: 90 } },
    ]),
  );
});

test('a round waiting on a condition says on what, and the wait is taken back', async () => {
  const asked: Asked[] = [];
  const waiting = { ...ROUND, when: { on: 'reset', pause: 80 } };
  served({
    ...commanded(asked),
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: PROJECTS.projects.map((each) =>
        each.rounds.length ? { ...each, rounds: [waiting] } : each,
      ),
    }),
  });
  const { user } = open('/workspace', OWNER);
  const round = await screen.findByRole('region', { name: /^Krug / });
  within(round).getByText('Kreće kad se tjedni limit obnovi · staje na 80 % tjedna');
  expect(within(round).queryByRole('button', { name: /^Pokreni chatove/ })).toBeNull();
  await user.click(within(round).getByRole('button', { name: 'Otkaži' }));
  await waitFor(() => expect(asked).toEqual([{ kind: 'cancel', round: ROUND.id }]));
});

test('a new chat is set to start every day, waits under its project and is called off there', async () => {
  const asked: Asked[] = [];
  const kept: Asked[] = [];
  served({
    'GET /api/workspace/commands': () => ({ commands: kept }),
    'POST /api/workspace/commands': async (request) => {
      const given = (await request.json()) as Asked;
      asked.push(given);
      const command = { ...COMMAND, ...given, kind: 'chat', id: 7, state: 'waiting' };
      if (given.kind === 'chat') kept.push(command);
      return command;
    },
  });
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  await user.click(within(alpha).getByRole('button', { name: 'Novi chat' }));
  const form = screen.getByRole('region', { name: 'Novi chat' });
  await user.keyboard('catchup');
  await user.click(within(form).getByRole('button', { name: 'Pokreni kad…' }));
  const dialog = await screen.findByRole('dialog');
  await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Ponavljanje' }), 'day');
  await user.click(within(dialog).getByRole('button', { name: 'Postavi' }));
  await waitFor(() => expect(asked).toHaveLength(1));
  const [chat] = asked;
  expect(chat).toMatchObject({
    kind: 'chat',
    folder: '/work/alpha',
    text: 'catchup',
    when: { on: 'time', every: 'day', pause: null },
  });
  const at = new Date((chat.when as { at: string }).at);
  expect([at.getHours(), at.getMinutes()]).toEqual([3, 30]);
  expect(screen.queryByRole('region', { name: 'Novi chat' })).toBeNull();
  await within(alpha).findByText(/^Kreće svaki dan, sljedeći put /);
  await user.click(within(alpha).getByRole('button', { name: 'Otkaži' }));
  await waitFor(() => expect(asked.at(-1)).toEqual({ kind: 'cancel', text: '7' }));
});

const OFFERED = [
  {
    engine: 'claude',
    value: 'opus',
    name: 'Opus 5.5',
    resolved: 'claude-opus-5-5',
    standard: true,
  },
  {
    engine: 'claude',
    value: 'fable',
    name: 'Fable 5.1',
    resolved: 'claude-fable-5-1',
    standard: false,
  },
];

test('a new round starts its coordinator on the model chosen in the form', async () => {
  const asked: Asked[] = [];
  served({
    ...commanded(asked),
    'GET /api/workspace/projects': () => ({ ...PROJECTS, models: OFFERED }),
  });
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  await user.click(within(alpha).getByRole('button', { name: 'Novi krug' }));
  const form = screen.getByRole('region', { name: 'Novi krug' });
  await user.click(within(form).getByRole('button', { name: 'Model: Opus 5.5' }));
  expect(screen.getByRole('menuitemradio', { name: 'Opus 5.5' })).toHaveProperty(
    'ariaChecked',
    'true',
  );
  await user.click(screen.getByRole('menuitemradio', { name: 'Fable 5.1' }));
  await user.click(within(form).getByRole('button', { name: 'Otvori koordinatora' }));
  await waitFor(() =>
    expect(asked).toEqual([
      { kind: 'chat', folder: '/work/alpha', text: 'nastavi', engine: 'claude', model: 'fable' },
    ]),
  );
});

test('a chat set to start later keeps the model chosen, and the one it would get is not sent', async () => {
  const asked: Asked[] = [];
  served({
    'GET /api/workspace/projects': () => ({ ...PROJECTS, models: OFFERED }),
    'POST /api/workspace/commands': async (request) => {
      const given = (await request.json()) as Asked;
      asked.push(given);
      return { ...COMMAND, ...given, id: asked.length, state: 'waiting' };
    },
  });
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  for (const model of ['Opus 5.5', 'Fable 5.1']) {
    await user.click(within(alpha).getByRole('button', { name: 'Novi chat' }));
    const form = screen.getByRole('region', { name: 'Novi chat' });
    await user.keyboard('catchup');
    await user.click(within(form).getByRole('button', { name: 'Model: Opus 5.5' }));
    await user.click(screen.getByRole('menuitemradio', { name: model }));
    await user.click(within(form).getByRole('button', { name: 'Pokreni kad…' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Postavi' }));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Novi chat' })).toBeNull());
  }
  expect(asked.map(({ model }) => model)).toEqual([undefined, 'fable']);
});

test('a workspace that names no model a chat would get offers no choice in the form', async () => {
  served({
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      models: OFFERED.map(({ standard: _standard, ...model }) => model),
    }),
  });
  const { user } = open('/workspace', OWNER);
  const alpha = await screen.findByRole('region', { name: 'Alpha' });
  await user.click(within(alpha).getByRole('button', { name: 'Novi chat' }));
  const form = screen.getByRole('region', { name: 'Novi chat' });
  expect(within(form).queryByRole('button', { name: /^Model:/ })).toBeNull();
});

test('a coordinator that says its round is finished is offered to close, once it rests', async () => {
  const asked: Asked[] = [];
  const finished = {
    ...ROUND,
    started: '2026-11-11T13:40:00Z',
    done: '2026-11-11T15:00:00Z',
    chats: [],
  };
  served({
    ...commanded(asked),
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: PROJECTS.projects.map((each) =>
        each.rounds.length ? { ...each, rounds: [finished] } : each,
      ),
    }),
  });
  const { user } = open('/workspace', OWNER);
  const round = await screen.findByRole('region', { name: /^Krug / });
  await user.click(within(round).getByRole('button', { name: 'Zatvori' }));
  await waitFor(() => expect(asked).toEqual([{ kind: 'close', session: 'lead' }]));
});

test("a closed round's coordinator stays on the page after it stops, until its owner closes it", async () => {
  const asked: Asked[] = [];
  const lead = {
    ...CHAT,
    id: 'lead-old',
    title: 'Koordinator kruga',
    at: AT,
    open: false,
    state: 'closed',
    kept: true,
  };
  const [general, alpha] = PROJECTS.projects;
  served({
    ...commanded(asked),
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [general, { ...alpha, rounds: [], chats: [lead] }],
    }),
  });
  const { user } = open('/workspace', OWNER);
  const project = await screen.findByRole('region', { name: 'Alpha' });
  expect(within(project).queryByRole('button', { name: /Alpha/, expanded: false })).toBeNull();
  const row = within(project)
    .getByRole('button', { name: /Koordinator kruga/ })
    .closest('li') as HTMLElement;
  await user.click(within(row).getByRole('button', { name: 'Zatvori' }));
  await waitFor(() => expect(asked).toEqual([{ kind: 'close', session: 'lead-old' }]));
});

test('the spend shows the tokens of the month by project, model, round and chat beside the limits', async () => {
  const asked: (string | null)[] = [];
  const tokens = (worth: number, unpriced: string[] = []) => ({
    turns: 40,
    input: 1_200_000,
    output: 30_000,
    cache_read: 25_000_000,
    cache_write: 400_000,
    worth,
    unpriced,
  });
  served({
    'GET /api/workspace/spend': (request) => {
      const chosen = new URL(request.url).searchParams.get('month');
      asked.push(chosen);
      return {
        months: [
          { month: '2026-11', ...tokens(12.5, ['claude-fable-5-2']), api: 0.75 },
          { month: '2026-10', ...tokens(3), api: 0 },
        ],
        month: chosen ?? '2026-11',
        days: [{ day: '2026-11-12', ...tokens(12.5), api: 0.75 }],
        projects: [{ project: 'alpha', ...tokens(12.5) }],
        models: [
          { name: 'claude-opus-5-5', ...tokens(12.5) },
          { name: 'claude-fable-5-2', ...tokens(0, ['claude-fable-5-2']) },
        ],
        rounds: [{ round: ROUND.id, ...tokens(10) }],
        chats: [{ chat: 'one', project: 'alpha', title: 'Kod → Krugovi', ...tokens(10) }],
        actions: [{ action: 'text.summarise', runs: 3, cost: 0.75 }],
        limits: [
          { at: '2026-11-12T09:00:00Z', session: 35, week: 18 },
          { at: '2026-11-12T13:00:00Z', session: 62, week: 21 },
        ],
        rate: 2,
        weeks: [],
      };
    },
  });
  const { user } = open('/workspace?view=spend', OWNER);
  const month = await screen.findByRole('region', { name: 'Mjesec' });
  within(month).getByRole('row', { name: 'Iz cachea 25 M' });
  within(month).getByText('* Bez cijene: claude-fable-5-2');
  const projects = screen.getByRole('region', { name: 'Po projektima' });
  within(projects).getByRole('row', { name: /^Alpha 1,2 M 30 k 25 M 400 k 12,50 \$ ≈ 25 %$/ });
  const models = screen.getByRole('region', { name: 'Po modelima' });
  within(models).getByRole('row', { name: /^claude-fable-5-2 .* — ·$/ });
  const chats = screen.getByRole('region', { name: 'Po chatovima' });
  within(chats).getByRole('row', { name: /^Kod → Krugovi Alpha .* ≈ 20 %$/ });
  const days = screen.getByRole('region', { name: 'Po danima' });
  within(days).getByRole('row', { name: '12. 11. 40 12,50 $ 62 % 21 % 0,75 $' });
  screen.getByRole('region', { name: 'Radnje Ponistre' });
  await user.selectOptions(within(month).getByRole('combobox'), '2026-10');
  await waitFor(() => expect(asked).toEqual([null, '2026-10']));
});

test("the answer to the owner's latest words stays the chat's anchor when another chat's turn follows it", async () => {
  served({
    'GET /api/workspace/chats/:session': (_request, { session }) => ({
      id: session,
      title: null,
      state: 'working',
      waitingFor: null,
      said:
        session === 'lead'
          ? [
              { role: 'user', text: 'zašto prvo testovi?', at: AT },
              { role: 'tool', text: 'Bash git status', at: AT },
              { role: 'assistant', text: 'Zato što ništa ne čeka.', at: AT },
              { role: 'harness', kind: 'peer', text: 'alpha-de', at: AT },
              { role: 'tool', text: 'send_message', at: AT },
              { role: 'assistant', text: 'Odgovor drugom chatu.', at: AT },
            ]
          : [],
    }),
  });
  open('/workspace', OWNER);
  const chat = await screen.findByRole('region', { name: 'Razgovor' });
  const answer = await within(chat).findByText('Zato što ništa ne čeka.');
  expect(answer.closest('li')?.hasAttribute('data-anchor')).toBe(true);
  const other = within(chat).getByText('Odgovor drugom chatu.');
  expect(other.closest('li')?.hasAttribute('data-anchor')).toBe(false);
});

test('a chat its owner stopped says it waits for the word to go on, and its stop is a line of the conversation', async () => {
  const [general, alpha] = PROJECTS.projects;
  served({
    'GET /api/workspace/projects': () => ({
      ...PROJECTS,
      projects: [
        general,
        {
          ...alpha,
          rounds: [],
          chats: [alpha.chats[0], { ...alpha.chats[1], stopped: true }],
        },
      ],
    }),
    'GET /api/workspace/chats/:session': (_request, { session }) => ({
      id: session,
      title: null,
      state: 'idle',
      waitingFor: null,
      said: [
        { role: 'user', text: 'radi', at: AT },
        { role: 'harness', kind: 'stopped', text: '', at: AT },
      ],
    }),
  });
  const { user } = open('/workspace', OWNER);
  const busy = await screen.findByRole('button', { name: /Nova tablica/ });
  within(busy).getByRole('img', { name: 'Zaustavljen, čeka „nastavi”' });
  await user.click(busy);
  const chat = screen.getByRole('region', { name: 'Razgovor' });
  const stop = await within(chat).findByText('Zaustavljeno');
  expect(stop.closest('li')?.className).toContain('self-center');
});
