import { expect, test } from 'vitest';
import type { Dataset } from './api';
import { paired } from './names';

const dataset = (name: string, mountpoint: string | undefined, used: number): Dataset => ({
  name,
  type: 'filesystem',
  mountpoint,
  used,
  available: 100,
  replication: null,
});

test('datasets stand under the name their mountpoint carries, whatever pool they are on', () => {
  const named = paired([
    dataset('media', '/mnt/media', 1000),
    dataset('media/movies', '/mnt/media/movies', 600),
    dataset('media/photos', '/mnt/personal/photos', 300),
    dataset('fast', '/fast', 700),
    dataset('fast/apps', '/mnt/apps', 400),
    dataset('fast/apps/mail', '/mnt/apps/mail', 250),
    dataset('fast/apps/mail/db', '/mnt/apps/mail/db', 50),
    dataset('fast/old', '/mnt/old', 200),
    dataset('fast/old/data', '/fast/old/data', 150),
    dataset('fast/mediamtx', '/mnt/mediamtx', 5),
    dataset('ponistra', undefined, 90),
  ]);
  expect(
    named.map(({ name, used, entries }) => [
      name,
      used,
      entries.map((each) => [each.path, each.dataset.name, each.used]),
    ]),
  ).toEqual([
    [
      'apps',
      400,
      [
        ['apps', 'fast/apps', 400],
        ['apps/mail', 'fast/apps/mail', 250],
      ],
    ],
    ['personal', 300, [['personal/photos', 'media/photos', 300]]],
    [
      'media',
      700,
      [
        ['media', 'media', 700],
        ['media/movies', 'media/movies', 600],
      ],
    ],
    ['work', 0, []],
    ['backup', 0, []],
    [
      null,
      205,
      [
        ['', 'fast/mediamtx', 5],
        ['', 'fast/old', 200],
      ],
    ],
  ]);
});
