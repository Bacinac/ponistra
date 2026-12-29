// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { open, serve } from './testing';

const OWNER = { workspace: true };

const ENGINE = {
  installed: true,
  signedIn: true,
  plan: null,
  usage: null,
  signing: null,
  refused: null,
};
const CLAUDE = { ...ENGINE, name: 'claude', title: 'Claude', vendor: 'Anthropic', plan: 'max' };
const CODEX = { ...ENGINE, name: 'codex', title: 'Codex', vendor: 'OpenAI', signedIn: false };
const GOOGLE = {
  ...ENGINE,
  name: 'antigravity',
  title: 'Antigravity',
  vendor: 'Google',
  signedIn: false,
};

const COMMAND = {
  folder: null,
  round: null,
  session: null,
  images: 0,
  auto: false,
  error: null,
  created_at: '2026-12-04T12:00:00Z',
};

type Asked = Record<string, unknown>;

test('an engine is added by choosing its vendor: its sign-in page opens and takes back what it gave', async () => {
  const asked: Asked[] = [];
  let codex: Omit<typeof CODEX, 'signing'> & {
    signing: { url: string | null; finishing: boolean } | null;
  } = { ...CODEX };
  serve({
    'GET /api/workspace/projects': () => ({
      projects: [],
      engines: [CLAUDE, codex, GOOGLE],
      hidden: [],
    }),
    'POST /api/workspace/commands': async (request: Request) => {
      const given = (await request.json()) as Asked;
      asked.push(given);
      if (given.address === 'x y')
        return {
          ...COMMAND,
          ...given,
          id: 2,
          kind: 'signin',
          state: 'failed',
          error: 'invalid_address',
        };
      codex = {
        ...codex,
        signing: { url: 'https://auth.openai.example/authorize', finishing: false },
      };
      return { ...COMMAND, ...given, id: 1, kind: 'signin', state: 'done' };
    },
  });
  const { user } = open('/settings/engines', OWNER);
  const engines = await screen.findByRole('region', { name: 'Pogoni' });
  const accounts = within(engines).getByRole('list', { name: 'Pogoni' });
  expect(
    within(accounts)
      .getAllByRole('listitem')
      .map((row) => row.textContent),
  ).toEqual(['AnthropicClaude · maxPotrošnja u Projektima']);
  const add = within(engines).getByRole('combobox', { name: 'Dodaj pogon…' });
  expect(
    within(add)
      .getAllByRole('option')
      .map((option) => option.textContent),
  ).toEqual(['Dodaj pogon…', 'OpenAI', 'Google']);
  await user.selectOptions(add, 'codex');
  await waitFor(() => expect(asked).toEqual([{ kind: 'signin', text: 'codex' }]));
  const openai = within(engines).getByRole('region', { name: 'OpenAI' });
  const link = await within(openai).findByRole('link', { name: 'Otvorite stranicu prijave' });
  expect(link.getAttribute('href')).toBe('https://auth.openai.example/authorize');
  await user.type(
    within(openai).getByRole('textbox', { name: 'Adresa ili kôd iz preglednika' }),
    'x y',
  );
  await user.click(within(openai).getByRole('button', { name: 'Dovrši' }));
  await within(openai).findByText('To nije adresa ni kôd prijave.');
  expect(asked.at(-1)).toEqual({ kind: 'signin', text: 'codex', address: 'x y' });
  await user.click(within(openai).getByRole('button', { name: 'Odustani' }));
  expect(within(engines).queryByRole('region', { name: 'OpenAI' })).toBeNull();
});

test("an engine's limits are taken out of the side bar of Projects and put back", async () => {
  const asked: Asked[] = [];
  let hidden: string[] = ['claude'];
  serve({
    'GET /api/workspace/projects': () => ({ projects: [], engines: [CLAUDE], hidden }),
    'POST /api/workspace/engines': async (request: Request) => {
      const given = (await request.json()) as { name: string; limits: boolean };
      asked.push(given);
      hidden = given.limits ? [] : [given.name];
      return new Response(null, { status: 204 });
    },
  });
  const { user } = open('/settings/engines', OWNER);
  const shown = await screen.findByRole<HTMLInputElement>('checkbox', {
    name: 'Potrošnja u Projektima',
  });
  expect(shown.checked).toBe(false);
  await user.click(shown);
  await waitFor(() => expect(shown.checked).toBe(true));
  expect(asked).toEqual([{ name: 'claude', limits: true }]);
});

test('a Claude account is added by its own sign-in, made the default and removed', async () => {
  const asked: Asked[] = [];
  const USAGE = { at: null, windows: [], error: null };
  let accounts = [
    { id: 'aaaa0001', name: 'Max', active: true, usage: USAGE, standard: true, off: false },
  ];
  let adding: { name: string; url: string | null; finishing: boolean; refused: null } | null = null;
  serve({
    'GET /api/workspace/projects': () => ({
      projects: [],
      engines: [CLAUDE],
      hidden: [],
      accounts,
      adding,
    }),
    'POST /api/workspace/commands': async (request: Request) => {
      const given = (await request.json()) as Asked;
      asked.push(given);
      if (given.account)
        adding = {
          name: 'Ultra',
          url: 'https://claude.example/oauth/authorize',
          finishing: false,
          refused: null,
        };
      if (given.address) {
        adding = null;
        accounts = [
          ...accounts,
          {
            id: 'aaaa0002',
            name: 'Ultra',
            active: false,
            usage: USAGE,
            standard: false,
            off: false,
          },
        ];
      }
      if (given.remove) accounts = accounts.filter((each) => each.id !== given.text);
      return { ...COMMAND, ...given, id: asked.length, state: 'done' };
    },
    'POST /api/workspace/account': async (request: Request) => {
      const given = (await request.json()) as { key: string };
      asked.push(given);
      accounts = accounts.map((each) => ({ ...each, standard: each.id === given.key }));
      return new Response(null, { status: 204 });
    },
  });
  const { user } = open('/settings/engines', OWNER);
  const section = await screen.findByRole('region', { name: 'Računi za Claude' });
  const list = within(section).getByRole('list', { name: 'Računi za Claude' });
  expect(
    within(list)
      .getAllByRole('listitem')
      .map((row) => row.textContent),
  ).toEqual(['Maxaktivan · zadani']);
  await user.click(within(section).getByRole('button', { name: 'Dodaj račun' }));
  await user.type(within(section).getByRole('textbox', { name: 'Naziv računa' }), 'Ultra');
  await user.click(within(section).getByRole('button', { name: 'Prijava' }));
  const link = await within(section).findByRole('link', { name: 'Otvorite stranicu prijave' });
  expect(link.getAttribute('href')).toBe('https://claude.example/oauth/authorize');
  await user.type(
    within(section).getByRole('textbox', { name: 'Adresa ili kôd iz preglednika' }),
    'code#state',
  );
  await user.click(within(section).getByRole('button', { name: 'Dovrši' }));
  const ultra = await within(list).findByText('Ultra');
  await user.click(within(ultra.closest('li')!).getByRole('button', { name: 'Radnje' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Postavi kao zadani' }));
  await waitFor(() =>
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((row) => row.textContent),
    ).toEqual(['Maxaktivan', 'Ultrazadani']),
  );
  await user.click(
    within(within(list).getByText('Max').closest('li')!).getByRole('button', { name: 'Radnje' }),
  );
  await user.click(await screen.findByRole('menuitem', { name: 'Ukloni' }));
  await user.click(await screen.findByRole('button', { name: 'Ukloni' }));
  await waitFor(() => expect(within(list).queryByText('Max')).toBeNull());
  expect(asked).toEqual([
    { kind: 'signin', text: 'claude', account: 'Ultra' },
    { kind: 'signin', text: 'claude', address: 'code#state' },
    { key: 'aaaa0002', standard: true },
    { kind: 'account', text: 'aaaa0001', remove: true },
  ]);
});

test('the engines are a page of Settings only for the owner of a workspace', async () => {
  serve({ 'GET /api/agents/clients': () => ({ url: '', clients: [] }) });
  open('/settings/agents', { workspace: false });
  const pages = await screen.findByRole('navigation', { name: 'Postavke' });
  expect(within(pages).queryByRole('link', { name: 'Pogoni' })).toBeNull();
});

test('removing a favorite in settings leaves a pinned one in place', async () => {
  const role = { engine: 'codex', model: 'sample', effort: 'medium' };
  const saved = { id: 'free', name: 'Rapid', coordinator: role, worker: role };
  const changes: unknown[] = [];
  serve({
    'GET /api/workspace/projects': () => ({
      projects: [],
      engines: [CLAUDE],
      models: [],
      defaults: {
        chat: null,
        coordinator: null,
        favorites: [saved, { ...saved, id: 'busy', name: 'Focus' }],
        projectFavorites: { '/work/alpha': 'busy' },
      },
    }),
    'POST /api/workspace/defaults': async (request: Request) => {
      changes.push(await request.json());
      return {};
    },
  });
  const { user } = open('/settings/engines', OWNER);
  const pinned = await screen.findByRole<HTMLButtonElement>('button', {
    name: 'Ukloni Focus iz favorita',
  });
  expect(pinned.disabled).toBe(true);
  await user.click(screen.getByRole('button', { name: 'Ukloni Rapid iz favorita' }));
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Ukloni' }));
  await waitFor(() => expect(changes).toEqual([{ favorite: { action: 'remove', id: 'free' } }]));
});

test("a default model is any signed-in engine's, at one of its efforts or the engine's own", async () => {
  const asked: unknown[] = [];
  const efforts = [
    { value: 'medium', name: 'Medium' },
    { value: 'xhigh', name: 'Xhigh' },
  ];
  let chat: unknown = null;
  serve({
    'GET /api/workspace/projects': () => ({
      projects: [],
      engines: [CLAUDE, { ...CODEX, signedIn: true }, GOOGLE],
      hidden: [],
      models: [
        { engine: 'claude', value: 'opus', name: 'Opus 5.5', standard: true, efforts: [] },
        { engine: 'codex', value: 'gpt-6.3-astra', name: 'GPT-6.3 Astra', efforts },
        { engine: 'antigravity', value: 'gemini', name: 'Gemini', efforts: [] },
      ],
      defaults: { chat, coordinator: null },
    }),
    'POST /api/workspace/defaults': async (request: Request) => {
      const given = (await request.json()) as { chat: unknown };
      asked.push(given);
      chat = given.chat;
      return { chat, coordinator: null };
    },
  });
  const { user } = open('/settings/engines', OWNER);
  const section = (await screen.findByRole('heading', { name: 'Zadani modeli' })).closest(
    'section',
  )!;
  const model = within(section).getByRole<HTMLSelectElement>('combobox', {
    name: 'Zadani model za razgovore',
  });
  expect(model.value).toBe('claude/opus');
  expect([...model.options].map((option) => option.text)).toEqual([
    'Claude · Opus 5.5',
    'Codex · GPT-6.3 Astra',
  ]);
  expect(within(section).queryByRole('combobox', { name: 'Razina razmišljanja' })).toBeNull();
  await user.selectOptions(model, 'codex/gpt-6.3-astra');
  const effort = await within(section).findByRole<HTMLSelectElement>('combobox', {
    name: 'Razina razmišljanja',
  });
  expect(effort.value).toBe('');
  await user.selectOptions(effort, 'xhigh');
  await waitFor(() => expect(effort.value).toBe('xhigh'));
  expect(asked).toEqual([
    { chat: { engine: 'codex', model: 'gpt-6.3-astra', effort: null } },
    { chat: { engine: 'codex', model: 'gpt-6.3-astra', effort: 'xhigh' } },
  ]);
});
