export type SortKey = 'title' | 'kind' | 'updated_at' | 'size';

export interface Sort {
  key: SortKey;
  descending: boolean;
}

const SORT_KEY = 'ponistra.sort';
const SORT_KEYS: SortKey[] = ['title', 'kind', 'updated_at', 'size'];
const BY_TITLE: Sort = { key: 'title', descending: false };

export function storedSort(): Sort {
  try {
    const sort = JSON.parse(localStorage.getItem(SORT_KEY) ?? 'null') as Sort | null;
    if (sort && SORT_KEYS.includes(sort.key))
      return { key: sort.key, descending: !!sort.descending };
  } catch {
    return BY_TITLE;
  }
  return BY_TITLE;
}

const PREVIEW_KEY = 'ponistra.preview';

export function storedPreview(): boolean {
  try {
    return localStorage.getItem(PREVIEW_KEY) === 'on';
  } catch {
    return false;
  }
}

export function storePreview(on: boolean) {
  try {
    localStorage.setItem(PREVIEW_KEY, on ? 'on' : 'off');
  } catch {
    return;
  }
}

export function storeSort(sort: Sort) {
  try {
    localStorage.setItem(SORT_KEY, JSON.stringify(sort));
  } catch {
    return;
  }
}

export function between<T>(ordered: T[], from: T, to: T): T[] {
  const start = ordered.indexOf(from);
  const end = ordered.indexOf(to);
  if (start < 0 || end < 0) return [to];
  return ordered.slice(Math.min(start, end), Math.max(start, end) + 1);
}

const sized =
  (unit: number, name: string) =>
  (bytes: number, formatAmount: (value: number) => string): string =>
    `${formatAmount(bytes > 0 ? Math.max(bytes / unit, 0.01) : 0)} ${name}`;

/** A file's size, always in MB, so that sizes compare by their digits alone. */
export const formatSize = sized(1e6, 'MB');

/** Space on a disk or in memory, always in GB. */
export const formatSpace = sized(1e9, 'GB');

/** What the address sends, saved by the browser under the name it gives; a refusal fails the
 * download rather than replacing the page. */
export const saveFrom = (href: string) =>
  Object.assign(document.createElement('a'), { href, download: '' }).click();
