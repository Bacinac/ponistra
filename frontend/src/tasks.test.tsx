// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { open, serve } from './testing';

test('finishing a task updates its group and the group counts', async () => {
  let done = false;
  serve({
    'GET /api/calendar/days-off': () => ({ days_off: [] }),
    'GET /api/tasks': () => ({
      tasks: [
        { id: 1, text: 'Naručiti papir', due: null, done },
        { id: 2, text: 'Provjeriti zalihu', due: null, done: false },
      ],
    }),
    'PATCH /api/tasks/1': () => {
      done = true;
      return {};
    },
  });
  open('/tasks');
  const pending = await screen.findByRole('region', { name: 'Bez roka' });
  expect(within(pending).getByRole('heading').textContent).toContain('2');
  fireEvent.click(within(pending).getByRole('checkbox', { name: 'Dovršeno: Naručiti papir' }));
  const completed = await screen.findByRole('region', { name: 'Dovršeni' });
  expect(within(completed).getByText('Naručiti papir')).toBeTruthy();
  expect(within(pending).getByRole('heading').textContent).toContain('1');
});
