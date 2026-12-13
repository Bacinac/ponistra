// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { downloads, open, serve } from './testing';

const health = {
  version: '0.1.99',
  services: { database: true, converter: true, printer: true, ocr: true },
  snapshots: { count: 3, newest: '2026-10-24T01:00:00Z', due: '2026-10-25T01:00:00Z', late: false },
  disks: [{ holds: ['files', 'snapshots'], free: 2e10, total: 5e10 }],
  stored: { database: 1e7, files: 2e7, dead: 3e6 },
  archive: { at: '2026-11-10T16:00:00Z', error: '', late: false },
  check: { at: '2026-11-10T02:00:00Z', error: '' },
  queues: { jobs: 0, ocr: 0, text: 0, unread: 0, batches: 0 },
};

const setting = {
  endpoint: 'https://abc.eu.r2.cloudflarestorage.com',
  bucket: 'ponistra-backup',
  access_key: 'a'.repeat(32),
  hint: 'wxyz',
  lost: false,
  generation: '2026-10-24',
  mirrored_at: '2026-10-24T14:16:13Z',
  protected: false,
  error: '',
  late: false,
};

test('an administrator sets the off-site copy, is told its bucket allows deleting and takes the kit once', async () => {
  let saved = false;
  const sent: unknown[] = [];
  serve({
    'GET /api/health': () => ({
      ...health,
      offsite: { locked: 30, setting: saved ? setting : null },
    }),
    'PATCH /api/backups/offsite': async (request) => {
      sent.push(await request.json());
      if (sent.length === 1)
        return Response.json({ error: 'offsite_unreachable' }, { status: 422 });
      saved = true;
      return {
        kit: { ...setting, secret: 'secret-wxyz', emergency: 'ABCD-EFGH-JKMN-PQRS-TUVW-XYZ2' },
      };
    },
  });
  const files = downloads();
  const { user } = open('/health', { is_admin: true });

  await screen.findByText(/Kopija izvan poslužitelja nije postavljena/);
  await user.click(screen.getByRole('button', { name: 'Postavi…' }));
  const form = screen.getByRole('dialog', { name: 'Kopija izvan poslužitelja' });
  expect(form.textContent).toContain('najmanje 30 dana.');
  await user.type(within(form).getByLabelText('Adresa (S3 API)'), setting.endpoint);
  await user.type(within(form).getByLabelText('Spremnik (bucket)'), setting.bucket);
  await user.type(
    within(form).getByLabelText('Ključ za pristup (Access Key ID)'),
    setting.access_key,
  );
  await user.type(within(form).getByLabelText('Tajni ključ (Secret Access Key)'), 'secret-wxyz');
  await user.click(within(form).getByRole('button', { name: 'Provjeri i spremi' }));
  await within(form).findByText(/Adresa spremnika ne odgovara/);
  await user.click(within(form).getByRole('button', { name: 'Provjeri i spremi' }));

  const kit = await screen.findByRole('dialog', { name: 'Paket za oporavak' });
  expect(kit.textContent).toContain('PONISTRA_EMERGENCY_KEY=ABCD-EFGH-JKMN-PQRS-TUVW-XYZ2');
  await user.click(within(kit).getByRole('button', { name: 'Preuzmi' }));
  expect(files.map(({ name }) => name)).toEqual([expect.stringMatching(/^ponistra-.+-kit\.txt$/)]);
  const text = await files[0].file.text();
  expect(text).toContain(`PONISTRA_OFFSITE_BUCKET=${setting.bucket}\n`);
  expect(text).toContain('PONISTRA_OFFSITE_SECRET=secret-wxyz\n');
  await user.click(within(kit).getByRole('button', { name: 'Zatvori' }));

  await screen.findByText('Spremnik dopušta brisanje', { exact: true });
  screen.getByText(/Spremnik dopušta brisanje, pa kopiju.*najmanje 30 dana\./);
  await waitFor(() => screen.getByRole('button', { name: 'Promijeni…' }));
  expect(sent[1]).toEqual({
    endpoint: setting.endpoint,
    bucket: setting.bucket,
    access_key: setting.access_key,
    secret: 'secret-wxyz',
  });

  await user.click(screen.getByRole('button', { name: 'Promijeni…' }));
  const again = screen.getByRole('dialog', { name: 'Kopija izvan poslužitelja' });
  expect(within(again).getByRole('button', { name: 'Provjeri i spremi' })).toHaveProperty(
    'disabled',
    true,
  );
});

test('the primary shows its standby, how far behind it is and why it is late', async () => {
  serve({
    'GET /api/health': () => ({
      ...health,
      offsite: { locked: 30, setting },
      standby: {
        peer: '10.0.0.7:5432',
        database: { at: '2026-12-04T09:59:58Z', lag: 2, behind: 4096 },
        files: {
          at: '2026-12-04T09:20:00Z',
          reported: '2026-12-04T10:00:00Z',
          lag: 2400,
          missing: 3,
          error: 'the primary’s file abc does not match its name',
        },
        problem: 'files_failed',
        address: null,
      },
    }),
  });
  open('/health', { is_admin: true });

  const section = await screen.findByRole('region', { name: 'Pričuvna instalacija' });
  expect(section.textContent).toContain(
    'Pričuvna instalacija ne uspijeva preuzeti datoteke: the primary’s file abc does not match its name',
  );
  expect(within(section).getByText('10.0.0.7:5432')).toBeTruthy();
  expect(within(section).getByText('0:40:00')).toBeTruthy();
  expect(within(section).getByText('3')).toBeTruthy();
});

test('the primary shows whether it holds the pair’s address and who does instead', async () => {
  serve({
    'GET /api/health': () => ({
      ...health,
      offsite: { locked: 30, setting },
      standby: {
        peer: '10.0.0.7:5432',
        database: null,
        files: null,
        problem: 'disconnected',
        address: {
          address: '10.0.0.10',
          held: false,
          at: '2026-12-04T10:00:00Z',
          elsewhere: '02:00:00:00:02:12',
          error: '',
          problem: 'address_elsewhere',
        },
        takeover: { witnesses: ['10.0.0.2', '10.0.0.3', '10.0.0.4'], problem: 'blind' },
      },
    }),
  });
  open('/health', { is_admin: true });

  const section = await screen.findByRole('region', { name: 'Pričuvna instalacija' });
  expect(section.textContent).toContain(
    'Adresu para drži drugi uređaj, a pričuvna instalacija ne potvrđuje da je ova glavna: 02:00:00:00:02:12',
  );
  const row = within(section).getByText('Adresa para').closest('tr')!;
  expect(row.textContent).toContain('10.0.0.10');
  expect(within(section).getByText('Na ovoj instalaciji').closest('tr')!.textContent).toContain(
    'Ne',
  );
  expect(section.textContent).toContain(
    'Pričuvna instalacija ne vidi većinu svjedoka, pa ne bi preuzela kad ova nestane.',
  );
  expect(within(section).getByText('Preuzima sama').closest('tr')!.textContent).toContain('Ne');
  expect(within(section).getByText('Svjedoci').closest('tr')!.textContent).toContain(
    '10.0.0.2, 10.0.0.3, 10.0.0.4',
  );
});

test('the primary away from home tells what its return waits for and what the old primary kept', async () => {
  serve({
    'GET /api/health': () => ({
      ...health,
      offsite: { locked: 30, setting },
      standby: {
        peer: '10.0.0.7:5432',
        database: { at: '2026-12-04T09:59:58Z', lag: 2, behind: 0 },
        files: null,
        problem: '',
        address: null,
        home: {
          home: '10.0.0.7:5432',
          here: false,
          waiting: 'meeting',
          ready_at: '2026-12-04T09:40:00Z',
          tried_at: null,
          error: '',
        },
        rejoin: {
          state: 'held',
          told_at: '2026-12-04T09:30:00Z',
          reason: '',
          records: 1200,
          commits: 3,
          tables: ['documents_document'],
          first: '2026-12-04T09:01:00Z',
          last: '2026-12-04T09:02:00Z',
          kept: '/srv/ponistra/volumes/keeper/dropped/20261204T093000Z',
        },
      },
    }),
  });
  open('/health', { is_admin: true });

  const section = await screen.findByRole('region', { name: 'Pričuvna instalacija' });
  expect(section.textContent).toContain(
    'Stara glavna ima upise kojih ova instalacija nema i čeka naredbu ponistra standby. Spremljeni su u /srv/ponistra/volumes/keeper/dropped/20261204T093000Z',
  );
  expect(within(section).getByText('Dom para').closest('tr')!.textContent).toContain(
    '10.0.0.7:5432',
  );
  expect(within(section).getByText('Glavna je doma').closest('tr')!.textContent).toContain('Ne');
  expect(within(section).getByText('Povratak doma čeka').closest('tr')!.textContent).toContain(
    'kraj sastanka',
  );
  expect(
    within(section).getByText('Zapisi nakon preuzimanja').closest('tr')!.textContent,
  ).toContain('1.200');
  expect(within(section).getByText('Upisi korisnika').closest('tr')!.textContent).toContain('3');
  expect(within(section).getByText('Tablice').closest('tr')!.textContent).toContain(
    'documents_document',
  );
});

test('an installation without a peer shows no standby', async () => {
  serve({
    'GET /api/health': () => ({ ...health, offsite: { locked: 30, setting }, standby: null }),
  });
  open('/health', { is_admin: true });
  await screen.findByRole('heading', { name: 'Kopija izvan poslužitelja' });
  expect(screen.queryByRole('heading', { name: 'Pričuvna instalacija' })).toBeNull();
});

test('a check that found the repository damaged is shown with the damage it named', async () => {
  serve({
    'GET /api/health': () => ({
      ...health,
      check: {
        at: '2026-12-13T02:00:00Z',
        error: 'pack 084d696e: does not exist\n\nThe repository contains damaged pack files.',
      },
      offsite: { locked: 30, setting },
      standby: null,
    }),
  });
  open('/health', { is_admin: true });
  expect(
    await screen.findByText(
      'Spremište sigurnosnih kopija je oštećeno: pack 084d696e: does not exist',
    ),
  ).toBeTruthy();
  expect(screen.getByText('Provjera spremišta')).toBeTruthy();
});
