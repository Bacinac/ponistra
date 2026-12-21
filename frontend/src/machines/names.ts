import type { Dataset } from './contract';

/** The names every server's data goes by, whatever its pools are called: a dataset mounted at
 * `/mnt/<name>` or below it carries the name, and no other record of the pairing is kept. */
export const NAMES = ['apps', 'personal', 'media', 'work', 'backup'] as const;
export type StorageName = (typeof NAMES)[number];

export interface Paired {
  /** The mountpoint without `/mnt/`, empty for a dataset that carries none of the names. */
  path: string;
  dataset: Dataset;
  /** What the dataset and those below it under the same name take. */
  used: number;
  /** Its parent carries the same name, so its space and copies are within the parent's. */
  nested: boolean;
}

export interface Named {
  name: StorageName | null;
  entries: Paired[];
  used: number;
  /** What its datasets can still take together: those on one pool or under one quota share it. */
  free: number;
}

/** A technical name as a page shows it, a hostname or the path under `/mnt`: with a capital. */
export const titled = (path: string) => path.charAt(0).toUpperCase() + path.slice(1);

/** What a thing goes by on a page: the name people gave it, else its own with a capital. */
export const shown = ({ name, title }: { name: string; title?: string }) => title || titled(name);

/** What a dataset goes by: its place under the five names, else the name people gave it, null
 * for one with neither. */
export const titleOf = (dataset: Dataset) =>
  nameOf(dataset) ? titled(dataset.mountpoint!.slice('/mnt/'.length)) : dataset.title || null;

const nameOf = ({ mountpoint = '' }: Dataset): StorageName | null =>
  NAMES.find((name) => `${mountpoint}/`.startsWith(`/mnt/${name}/`)) ?? null;
const isPool = ({ name }: Dataset) => !name.includes('/');
const above = (name: string) => name.slice(0, Math.max(0, name.lastIndexOf('/')));

function freeOf(tops: Dataset[], datasets: Dataset[]): number {
  const names = new Set(datasets.map((each) => each.name));
  const sum = (some: Dataset[]) => some.reduce((total, each) => total + free(each), 0);
  const free = (dataset: Dataset): number =>
    tops.includes(dataset)
      ? dataset.available
      : Math.min(
          dataset.available,
          sum(datasets.filter((each) => above(each.name) === dataset.name)),
        );
  return sum(datasets.filter((each) => !names.has(above(each.name))));
}

/** The machine's datasets under the five names, each with what carries it, then the rest under
 * null. A pool itself is left to the pools unless it carries a name, and a dataset deeper than one
 * level under its name, or below another of the rest, to its parent. */
export function paired(datasets: Dataset[]): Named[] {
  const shown = datasets.filter((each) => nameOf(each) || !isPool(each));
  const parentOf = ({ name }: Dataset) => shown.find((each) => each.name === above(name));
  const usedOf = (dataset: Dataset): number =>
    shown
      .filter((each) => parentOf(each) === dataset)
      .reduce(
        (sum, child) => sum + (nameOf(child) === nameOf(dataset) ? usedOf(child) : 0) - child.used,
        dataset.used,
      );
  return [...NAMES, null].flatMap((name) => {
    const entries = shown
      .filter((dataset) => nameOf(dataset) === name)
      .map((dataset) => {
        const parent = parentOf(dataset);
        return {
          path: name ? dataset.mountpoint!.slice('/mnt/'.length) : '',
          dataset,
          used: usedOf(dataset),
          nested: !!parent && nameOf(parent) === name,
        };
      });
    const tops = entries.filter((each) => !each.nested);
    const used = tops.reduce((sum, each) => sum + each.used, 0);
    const free = freeOf(
      tops.map((each) => each.dataset),
      datasets,
    );
    const listed = entries
      .filter((each) => !each.nested || (name && each.path.split('/').length <= 2))
      .sort((a, b) => a.path.localeCompare(b.path) || a.dataset.name.localeCompare(b.dataset.name));
    return name || listed.length > 0 ? [{ name, entries: listed, used, free }] : [];
  });
}
