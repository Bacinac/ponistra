import { afterEach, expect, test, vi } from 'vitest';
import { postJson } from '../api';
import { CONTRACT } from '../machines/contract';
import { computerApi } from './data';

afterEach(() => vi.unstubAllGlobals());

test("a machine's API through Ponistra names the contract its page reads, and nothing else does", async () => {
  const fetch = vi.fn(() => Promise.resolve(Response.json({})));
  vi.stubGlobal('document', { cookie: 'csrftoken=t' });
  vi.stubGlobal('fetch', fetch);
  const api = computerApi('c1', (key) => key);
  await api.get('/v1/guests/web');
  await api.send('PUT', '/v1/guests/web/backup', { backup: '6h' });
  await api.send('DELETE', '/v1/guests/web/snapshots/s1');
  await postJson('/api/computers/c1/targets', {});
  const headers = fetch.mock.calls.map(
    (call) => (call as unknown as [string, RequestInit])[1].headers as Record<string, string>,
  );
  const contract = String(CONTRACT);
  expect(headers[0]['Agent-Contract']).toBe(contract);
  for (const sent of headers.slice(1, 3))
    expect(sent).toMatchObject({
      'Agent-Contract': contract,
      'Content-Type': 'application/json',
      'X-CSRFToken': 't',
    });
  expect(headers[3]).not.toHaveProperty('Agent-Contract');
  expect(headers[3]).toMatchObject({ 'X-CSRFToken': 't' });
});
