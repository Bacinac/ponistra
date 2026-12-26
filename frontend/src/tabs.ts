import { useMemo } from 'react';
import { segment } from './address';
import { tableNameText } from './editor/formulas';
import type { MessageKey } from './i18n/hr';
import type { Tab } from './tree';

/** A tab's address under its document's or version's; the first tab's is that address itself. */
/** Where a search hit, a heading, a link or the name box leads in a tab: a block, or cells of
 * a table as the name box writes them, in the tab's first table where they name none or in the
 * block's. */
export interface Found {
  block: string | null;
  cell: string | null;
}

/** What the address's `block` and `cell` lead to, the same while they stay. */
export function useFound(params: URLSearchParams): Found | null {
  const block = params.get('block');
  const cell = params.get('cell');
  return useMemo(() => (block || cell ? { block, cell } : null), [block, cell]);
}

/** The query of an address leading to cells of a table (D16): `cell=B4` in the tab's first
 * table, `cell=Ulaz!B4` in another by its name, and beside its block where it has none. */
export function cellQuery(
  cells: string,
  table: { id: string; name: string | null; first: boolean },
): string {
  const cell = (text: string) => `cell=${encodeURIComponent(text)}`;
  if (table.first) return cell(cells);
  if (table.name) return cell(`${tableNameText(table.name)}!${cells}`);
  return `block=${encodeURIComponent(table.id)}&${cell(cells)}`;
}

export function tabHref(
  base: string,
  tab: Pick<Tab, 'id' | 'title'>,
  tabs?: readonly Pick<Tab, 'id'>[],
): string {
  return tabs?.[0]?.id === tab.id ? base : `${base}/${segment(tab.title, tab.id)}`;
}

// Tabs arrive depth first, so a parent is always seen before its subtabs.
export function tabDepths(tabs: readonly Tab[]): Map<string, number> {
  const depth = new Map<string, number>();
  for (const tab of tabs) depth.set(tab.id, tab.parent ? depth.get(tab.parent)! + 1 : 0);
  return depth;
}

export function tabLabel(tab: Tab, t: (key: MessageKey) => string): string {
  return tab.title || t('tab.untitled');
}

/** Where a tab goes: `position` counts the other subtabs of `parent`. */
export interface Place {
  parent: string | null;
  position: number;
}

export type Move = 'up' | 'down' | 'indent' | 'outdent';

export type Drop = 'before' | 'inside' | 'after';

function row(tabs: readonly Tab[], parent: string | null, without?: string): Tab[] {
  return tabs.filter((tab) => tab.parent === parent && tab.id !== without);
}

function indexIn(tabs: readonly Tab[], id: string): number {
  return tabs.findIndex((tab) => tab.id === id);
}

/** A document keeps at least one tab at its top. */
export function lastTab(tabs: readonly Tab[], tab: Tab): boolean {
  return !tab.parent && row(tabs, null).length === 1;
}

/** Where each move of a tab's menu takes it; null where it has nowhere to go. */
export function tabMoves(tabs: readonly Tab[], tab: Tab): Record<Move, Place | null> {
  const siblings = row(tabs, tab.parent);
  const at = indexIn(siblings, tab.id);
  const before = siblings[at - 1];
  const parent = tabs.find(({ id }) => id === tab.parent);
  return {
    up: before ? { parent: tab.parent, position: at - 1 } : null,
    down: at < siblings.length - 1 ? { parent: tab.parent, position: at + 1 } : null,
    indent: before ? { parent: before.id, position: row(tabs, before.id).length } : null,
    outdent: parent
      ? {
          parent: parent.parent,
          position: indexIn(row(tabs, parent.parent), parent.id) + 1,
        }
      : null,
  };
}

/** Where a tab dropped on another lands: before it, as its last subtab, or after it, which
 * under a tab with subtabs is as its first. Null where the tab would stay where it is. */
export function dropPlace(
  tabs: readonly Tab[],
  moving: string,
  target: Tab,
  drop: Drop,
): Place | null {
  for (let above: Tab | undefined = target; above;) {
    if (above.id === moving) return null;
    above = tabs.find(({ id }) => id === above!.parent);
  }
  const below = row(tabs, target.id, moving);
  let place: Place;
  if (drop === 'inside') place = { parent: target.id, position: below.length };
  else if (drop === 'after' && below.length) place = { parent: target.id, position: 0 };
  else {
    const at = indexIn(row(tabs, target.parent, moving), target.id);
    place = {
      parent: target.parent,
      position: drop === 'before' ? at : at + 1,
    };
  }
  const tab = tabs.find(({ id }) => id === moving)!;
  const now = indexIn(row(tabs, tab.parent), moving);
  return place.parent === tab.parent && place.position === now ? null : place;
}

export interface Heading {
  id: string;
  level: number;
  number: string | null;
  text: string;
}

/** The open tab's headings and the one whose section holds the cursor. */
export interface Outline {
  headings: Heading[];
  current: string | null;
}

function sameOutline(a: Outline | null, b: Outline | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.current === b.current &&
    a.headings.length === b.headings.length &&
    a.headings.every(({ id, level, number, text }, index) => {
      const other = b.headings[index];
      return (
        other.id === id && other.level === level && other.number === number && other.text === text
      );
    })
  );
}

/** Written by the open tab's editor and read by the tab list, so typing re-renders the list
 * alone and only when a heading or the section around the cursor changes. */
export function outlineStore() {
  let outline: Outline | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => outline,
    set: (next: Outline | null) => {
      if (sameOutline(outline, next)) return;
      outline = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type OutlineStore = ReturnType<typeof outlineStore>;

/** A heading as the side column lists it: whether it heads a branch, and whether that is open. */
export interface Listed {
  heading: Heading;
  branch: boolean;
  open: boolean;
}

/** The headings the side column shows: the top level, each branch open that holds the heading
 * being read or was opened by a press on it (`chosen`, which also keeps one closed), and all of
 * them where the list is `whole`. */
export function listedHeadings(
  headings: readonly Heading[],
  current: string | null,
  chosen: ReadonlyMap<string, boolean>,
  whole: boolean,
): Listed[] {
  const above: (number | null)[] = [];
  const stack: number[] = [];
  headings.forEach(({ level }, index) => {
    while (stack.length && headings[stack.at(-1)!].level >= level) stack.pop();
    above.push(stack.at(-1) ?? null);
    stack.push(index);
  });
  const read = new Set<number>();
  for (
    let at: number | null = headings.findIndex(({ id }) => id === current);
    at !== null && at >= 0;
    at = above[at]
  ) {
    read.add(at);
  }
  const branch = headings.map((_, index) => headings[index + 1] && above[index + 1] === index);
  const open = headings.map(
    (heading, index) => whole || (chosen.get(heading.id) ?? read.has(index)),
  );
  const shown = (index: number): boolean => {
    const parent = above[index];
    return parent === null || (open[parent] && shown(parent));
  };
  return headings.flatMap((heading, index) =>
    shown(index) ? [{ heading, branch: Boolean(branch[index]), open: open[index] }] : [],
  );
}
