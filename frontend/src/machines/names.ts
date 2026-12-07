import type { Dataset } from './api';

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
}

const nameOf = ({ mountpoint = '' }: Dataset): StorageName | null =>
  NAMES.find((name) => `${mountpoint}/`.startsWith(`/mnt/${name}/`)) ?? null;
const isPool = ({ name }: Dataset) => !name.includes('/');

/** The machine's datasets under the five names, each with what carries it, then the rest under
 * null. A pool itself is left to the pools unless it carries a name, and a dataset deeper than one
 * level under its name, or below another of the rest, to its parent. */
export function paired(datasets: Dataset[]): Named[] {
  const shown = datasets.filter((each) => nameOf(each) || !isPool(each));
  const parentOf = ({ name }: Dataset) =>
    shown.find((each) => each.name === name.slice(0, Math.max(0, name.lastIndexOf('/'))));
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
    const used = entries.reduce((sum, each) => sum + (each.nested ? 0 : each.used), 0);
    const listed = entries
      .filter((each) => !each.nested || (name && each.path.split('/').length <= 2))
      .sort((a, b) => a.path.localeCompare(b.path) || a.dataset.name.localeCompare(b.dataset.name));
    return name || listed.length > 0 ? [{ name, entries: listed, used }] : [];
  });
}
