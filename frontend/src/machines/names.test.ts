import { expect, test } from 'vitest';
import type { Dataset } from './contract';
import { paired } from './names';

const dataset = (
  name: string,
  mountpoint: string | undefined,
  used: number,
  available = 100,
): Dataset => ({
  name,
  type: 'filesystem',
  mountpoint,
  used,
  used_by_snapshots: 0,
  available,
  encrypted: false,
  guests: false,
  snapshots: null,
  snapshot_count: 0,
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

test('datasets on one pool or under one quota share what is free, those on two pools add it', () => {
  const free = (...datasets: Dataset[]) =>
    paired(datasets).find((each) => each.name === 'work')!.free;
  const fast = dataset('fast', '/fast', 90, 100);
  const quota = dataset('fast/team', '/fast/team', 60, 30);
  const one = (name: string, available: number) =>
    dataset(name, `/mnt/work/${name.replaceAll('/', '-')}`, 10, available);
  expect(free(fast, one('fast/a', 100), one('fast/b', 100))).toBe(100);
  expect(free(fast, one('fast/a', 20), one('fast/b', 30))).toBe(50);
  expect(free(fast, quota, one('fast/team/a', 30), one('fast/team/b', 30))).toBe(30);
  expect(
    free(fast, dataset('slow', '/slow', 10, 500), one('fast/a', 100), one('slow/a', 500)),
  ).toBe(600);
});
