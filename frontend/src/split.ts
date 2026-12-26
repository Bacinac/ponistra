import { useCallback, useState, useSyncExternalStore, type CSSProperties } from 'react';

/** A column the reader widens or narrows by the separator beside it, its width in pixels kept in
    their browser. The column's own CSS caps it at a share of the row, so a narrower window never
    loses the column across from it. */
export interface Column {
  name: string;
  initial: number;
  min: number;
  max: number;
}

export function clampWidth(column: Column, width: number): number {
  return Math.round(Math.min(column.max, Math.max(column.min, width)));
}

export const FOLDERS: Column = { name: 'folders', initial: 256, min: 192, max: 448 };

export const WIDE = '(min-width: 768px)';

function onWide(change: () => void) {
  const query = matchMedia(WIDE);
  query.addEventListener('change', change);
  return () => query.removeEventListener('change', change);
}

/** Whether the shell has its side column, Tailwind's `md`: below it the column is the drawer. */
export function useWide(): boolean {
  return useSyncExternalStore(onWide, () => matchMedia(WIDE).matches);
}

const keyOf = (column: Column) => `ponistra.width.${column.name}`;

export function storedWidth(column: Column): number {
  try {
    const width = Number(localStorage.getItem(keyOf(column)));
    return width ? clampWidth(column, width) : column.initial;
  } catch {
    return column.initial;
  }
}

/** The column's width and the custom property `--<name>` its classes read it from. */
export function useWidth(column: Column): [number, (width: number) => void, CSSProperties] {
  const [width, setWidth] = useState(() => storedWidth(column));
  const change = useCallback(
    (next: number) => {
      setWidth(next);
      try {
        localStorage.setItem(keyOf(column), String(next));
      } catch {
        return;
      }
    },
    [column],
  );
  return [width, change, { [`--${column.name}`]: `${width}px` } as CSSProperties];
}
