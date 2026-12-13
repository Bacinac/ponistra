// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { open, serve } from './testing';

const ivo = { id: 1, name: 'Ivo Bošković', email: 'ivo@example.com' };
const ana = { id: 2, name: 'Ana Horvat', email: 'ana@example.com' };

function entry(id: number, kind: string, fields: object = {}) {
  return {
    id,
    at: '2026-11-10T16:00:00Z',
    kind,
    actor: null,
    subject: null,
    address: null,
    detail: {},
    ...fields,
  };
}

test('an administrator reads the journal newest first, older pages on asking, narrowed by kind and person', async () => {
  const asked: string[] = [];
  serve({
    'GET /api/users': () => ({ users: [ivo, ana], groups: [] }),
    'GET /api/journal': (request) => {
      const query = new URL(request.url).searchParams;
      asked.push(query.toString());
      if (query.get('before') === '5')
        return { entries: [entry(4, 'installed', { actor: ivo, subject: ivo })], next: null };
      return {
        entries: [
          entry(9, 'signed_in', {
            actor: ana,
            address: '198.51.100.7',
            detail: { way: 'passkey', agent: 'Firefox' },
          }),
          entry(8, 'sign_in_failed', {
            subject: ana,
            address: '203.0.113.4',
            detail: { email: 'ana@example.com' },
          }),
          entry(7, 'user_changed', {
            actor: ivo,
            subject: ana,
            detail: { changed: ['name', 'admin'], admin: true, active: true },
          }),
          entry(6, 'setting_changed', {
            actor: ivo,
            detail: { setting: 'resource', change: 'added', name: 'Dvorana' },
          }),
          entry(5, 'problem', { detail: { problem: 'queue:text' } }),
        ],
        next: 5,
      };
    },
  });
  const { user } = open('/journal', { is_admin: true });

  await screen.findByText('198.51.100.7');
  const table = screen.getByRole('table');
  const rows = () =>
    within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) =>
        within(row)
          .getAllByRole('cell')
          .slice(1)
          .map((cell) => cell.textContent),
      );
  expect(rows()).toEqual([
    ['Ana Horvat', 'Prijava: pristupnim ključem', '198.51.100.7'],
    ['–', 'Neuspjela prijava: ana@example.com', '203.0.113.4'],
    ['Ivo Bošković', 'Promijenjen korisnik: Ana Horvat: ime, administrator: da', ''],
    ['Ivo Bošković', 'Promijenjena postavka: prostorije i resursi, dodano, Dvorana', ''],
    ['Ponistra', 'Problem: Čitanje teksta datoteka: stoji više od sat vremena', ''],
  ]);
  await user.click(screen.getByRole('button', { name: 'Starije' }));
  await waitFor(() => expect(rows()).toHaveLength(6));
  expect(rows()[5]).toEqual(['Ivo Bošković', 'Instalacija postavljena', '']);
  expect(screen.queryByRole('button', { name: 'Starije' })).toBeNull();

  await user.selectOptions(screen.getByLabelText('Vrsta'), 'Prijave');
  await user.selectOptions(screen.getByLabelText('Osoba'), 'Ana Horvat');
  await waitFor(() => expect(asked).toContain('group=sign_ins&user=2'));
});

test('an order to a computer names who gave it, the computer and the order, and a change of the primary its cause', async () => {
  const asked: string[] = [];
  serve({
    'GET /api/users': () => ({ users: [ivo, ana], groups: [] }),
    'GET /api/journal': (request) => {
      asked.push(new URL(request.url).searchParams.toString());
      return {
        entries: [
          entry(9, 'machine_ordered', {
            actor: ivo,
            address: '198.51.100.7',
            detail: { computer: 'prd', order: 'machine.restart' },
          }),
          entry(8, 'machine_ordered', {
            actor: ana,
            detail: { computer: 'dev', order: 'image.update' },
          }),
          entry(7, 'machine_ordered', {
            actor: ivo,
            detail: { computer: 'prd', order: 'pair.take' },
          }),
          entry(6, 'machine_ordered', {
            actor: ivo,
            detail: { computer: 'dev', order: 'copy.start', guest: 'web 1' },
          }),
          entry(5, 'machine_ordered', {
            actor: ivo,
            detail: { computer: 'prd', order: 'copy.return', guest: 'web' },
          }),
          entry(4, 'primary_changed', { detail: { cause: 'handover', peer: '10.0.0.5:5432' } }),
          entry(3, 'primary_changed', { detail: { cause: 'promote', peer: '10.0.0.5:5432' } }),
          entry(2, 'primary_changed', { detail: { cause: 'takeover', peer: '' } }),
          entry(1, 'problem', { detail: { problem: 'takeover', error: 'blind' } }),
          entry(0, 'primary_changed', { detail: { cause: 'home', peer: '10.0.0.7:5432' } }),
          entry(-1, 'standby_rejoined', {
            detail: {
              state: 'rejoined',
              peer: '10.0.0.7:5432',
              records: 1200,
              commits: 0,
              tables: [],
              kept: '/keeper/dropped/1',
            },
          }),
        ],
        next: null,
      };
    },
  });
  const { user } = open('/journal', { is_admin: true });

  await screen.findByText('198.51.100.7');
  const rows = within(screen.getByRole('table'))
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .slice(1)
        .map((cell) => cell.textContent),
    );
  expect(rows).toEqual([
    ['Ivo Bošković', 'Nalog računalu: prd, ponovno pokretanje', '198.51.100.7'],
    ['Ana Horvat', 'Nalog računalu: dev, ažuriranje sustava', ''],
    ['Ivo Bošković', 'Nalog računalu: prd, preuzimanje adresa para', ''],
    ['Ivo Bošković', 'Nalog računalu: dev, pokretanje pričuvne kopije, web 1', ''],
    ['Ivo Bošković', 'Nalog računalu: prd, povratak s pričuvne kopije, web', ''],
    ['Ponistra', 'Glavna instalacija promijenjena: uredna primopredaja, prije 10.0.0.5:5432', ''],
    ['Ponistra', 'Glavna instalacija promijenjena: ručno promicanje, prije 10.0.0.5:5432', ''],
    ['Ponistra', 'Glavna instalacija promijenjena: samostalno preuzimanje nakon pada glavne', ''],
    ['Ponistra', 'Problem: Pričuvna instalacija ne bi preuzela sama', ''],
    ['Ponistra', 'Glavna instalacija promijenjena: povratak u dom para, prije 10.0.0.7:5432', ''],
    [
      'Ponistra',
      'Stara glavna se vratila: postala pričuva, 10.0.0.7:5432, zapisa nakon preuzimanja 1.200, upisa korisnika 0, /keeper/dropped/1',
      '',
    ],
  ]);

  await user.selectOptions(screen.getByLabelText('Vrsta'), 'Računala i par');
  await waitFor(() => expect(asked).toContain('group=machines'));
});
