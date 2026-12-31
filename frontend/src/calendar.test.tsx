// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { open, serve } from './testing';

function wide(width: number) {
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        matches: Number(query.match(/min-width:\s*(\d+)px/)?.[1] ?? Infinity) <= width,
        media: query,
        onchange: null,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

test('a shared mailbox shows its own calendars to whom it is shared with', async () => {
  const asked: string[] = [];
  serve({
    'GET /api/calendar': (request) => {
      const box = new URL(request.url).searchParams.get('box');
      asked.push(box ?? '');
      return {
        calendars: [
          box
            ? { id: 2, name: 'Prodaja', color: 1, kind: 'own', read_only: true, account: null }
            : { id: 1, name: 'Moj', color: 0, kind: 'own', read_only: false, account: null },
        ],
        role: box ? 'read' : null,
        next_color: 0,
        unfollowed: [],
        failed: [],
        zone: 'Europe/Zagreb',
      };
    },
    'GET /api/calendar/events': () => ({
      events: [],
      bookings: [],
      holidays: [],
      days_off: [],
      birthdays: [],
    }),
    'GET /api/calendar/days-off': () => ({ days_off: [] }),
    'GET /api/calendar/resources': () => ({ resources: [] }),
    'GET /api/tasks': () => ({ tasks: [] }),
    'GET /api/mail/mailboxes': () => ({
      mailboxes: [{ id: 7, name: 'Prodaja', role: 'read', unseen: 3 }],
    }),
  });
  wide(1400);
  const { user, router, settled } = open('/calendar/month/2026-11-12?box=7');
  await settled();
  const shared = await screen.findByRole('link', { name: 'Prodaja' });
  expect(shared.getAttribute('aria-current')).toBe('page');
  expect(screen.queryByRole('button', { name: 'Novi događaj' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Tjedan' }));
  await waitFor(() => expect(router.state.location.search).toBe('?box=7'));

  await user.click(screen.getByRole('link', { name: 'Moj kalendar' }));
  await waitFor(() => expect(router.state.location.search).toBe(''));
  await screen.findByRole('button', { name: 'Novi događaj' });
  expect(asked).toContain('7');
  expect(asked).toContain('');
});

test('the calendar opens as a list on a phone and as a month on a wide screen', async () => {
  serve({
    'GET /api/calendar': () => ({
      calendars: [],
      next_color: 0,
      unfollowed: [],
      failed: [],
      zone: 'Europe/Zagreb',
    }),
    'GET /api/calendar/days-off': () => ({ days_off: [] }),
    'GET /api/calendar/resources': () => ({ resources: [] }),
    'GET /api/tasks': () => ({ tasks: [] }),
  });
  wide(390);
  const { user, router, settled } = open('/calendar');
  await settled();
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Popis' }).getAttribute('aria-pressed')).toBe('true'),
  );
  await user.click(screen.getByRole('button', { name: 'Mjesec' }));
  await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/calendar\/month\//));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Mjesec' }).getAttribute('aria-pressed')).toBe(
      'true',
    ),
  );

  wide(1400);
  await router.navigate('/calendar');
  await settled();
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Mjesec' }).getAttribute('aria-pressed')).toBe(
      'true',
    ),
  );
});

test('Danas waits while today is shown, and a calendar is saved only once it changes', async () => {
  serve({
    'GET /api/calendar': () => ({
      calendars: [{ id: 1, name: 'Moj', color: 0, kind: 'own', read_only: false, account: null }],
      role: null,
      next_color: 1,
      unfollowed: [],
      failed: [],
      zone: 'Europe/Zagreb',
    }),
    'GET /api/calendar/events': () => ({
      events: [],
      bookings: [],
      holidays: [],
      days_off: [],
      birthdays: [],
    }),
    'GET /api/calendar/days-off': () => ({ days_off: [] }),
    'GET /api/calendar/resources': () => ({ resources: [] }),
    'GET /api/tasks': () => ({ tasks: [] }),
  });
  wide(1400);
  const { user, settled } = open('/calendar/week');
  await settled();
  const today = screen.getByRole('button', { name: 'Danas' });
  expect(today).toHaveProperty('disabled', true);
  await user.click(screen.getByRole('button', { name: 'Sljedeće' }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Danas' })).toHaveProperty('disabled', false),
  );

  await user.click(screen.getByRole('button', { name: 'Postavke kalendara' }));
  fireEvent.contextMenu(screen.getByText('Moj'));
  await user.click(await screen.findByRole('menuitem', { name: 'Uredi kalendar' }));
  const dialog = await screen.findByRole('dialog');
  const save = within(dialog).getByRole('button', { name: 'Spremi' });
  expect(save).toHaveProperty('disabled', true);
  await user.click(within(dialog).getAllByRole('radio')[2]);
  expect(save).toHaveProperty('disabled', false);
});

test("a meeting of the organisation's calendar is deleted as a whole series, never changed", async () => {
  const deleted: string[] = [];
  serve({
    'GET /api/calendar': () => ({
      calendars: [
        { id: 3, name: 'Calendar', color: 2, kind: 'organisation', read_only: true, account: 9 },
      ],
      next_color: 0,
      unfollowed: [],
      failed: [],
      zone: 'Europe/Zagreb',
    }),
    'GET /api/calendar/days-off': () => ({ days_off: [] }),
    'GET /api/calendar/resources': () => ({ resources: [] }),
    'GET /api/tasks': () => ({ tasks: [] }),
    'GET /api/calendar/events': () => ({
      events: deleted.length
        ? []
        : [
            {
              event: 21,
              master: 21,
              calendar: 3,
              recurrence_id: '2026-11-02T09:00',
              summary: 'Kolegij',
              location: '',
              conference: '',
              all_day: false,
              start: '2026-11-02T09:00',
              end: '2026-11-02T10:00',
              status: 'confirmed',
              busy: true,
              private: false,
              recurring: true,
              moved: false,
              response: 'accepted',
              attendees: 2,
            },
          ],
      bookings: [],
      holidays: [],
      days_off: [],
      birthdays: [],
    }),
    'GET /api/calendar/events/:id': () => ({
      id: 21,
      calendar: 3,
      master: null,
      recurrence_id: null,
      summary: 'Kolegij',
      location: '',
      conference: '',
      description: '',
      all_day: false,
      start: '2026-11-02T09:00',
      end: '2026-11-02T10:00',
      zone: 'Europe/Zagreb',
      rrule: 'FREQ=WEEKLY;BYDAY=MO;COUNT=4',
      day_off: null,
      exdates: [],
      status: 'confirmed',
      busy: true,
      private: false,
      organizer: { email: 'ana@example.org', name: 'Ana' },
      attendees: [],
      response: 'accepted',
      reminders: [],
      read_only: true,
      removable: true,
      resources: [],
    }),
    'DELETE /api/calendar/events/:id': (request) => {
      deleted.push(new URL(request.url).search);
    },
  });
  wide(390);
  const { user, settled } = open('/calendar/agenda/2026-11-02');
  await settled();
  await user.click(await screen.findByText('Kolegij'));
  const opened = await screen.findByRole('dialog', { name: 'Događaj' });
  expect(within(opened).queryByRole('button', { name: 'Spremi' })).toBeNull();
  await user.click(await within(opened).findByRole('button', { name: 'Obriši' }));
  const asked = await screen.findByRole('dialog', { name: 'Obriši ponavljajući događaj' });
  expect(within(asked).getAllByRole('radio')).toHaveLength(1);
  expect(within(asked).getByLabelText('Sve u nizu')).toHaveProperty('checked', true);
  await user.click(within(asked).getByRole('button', { name: 'Obriši' }));
  await waitFor(() => expect(deleted).toHaveLength(1));
  expect(deleted[0]).toContain('scope=all');
});
