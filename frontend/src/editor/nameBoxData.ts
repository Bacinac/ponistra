import { cellQuery } from '../tabs';
import type { Context } from './command';
import { addressOf, placeText, pointedAt, rectOfAddress } from './formulas';
import { cellOf, tableIn } from './tableBase';
import type { TableView } from './tableView';
import { targetOf, type Target } from './tablesPlugin';
import type { Rect } from './tables';

export const PROBLEMS = { unknown: 'nameBox.unknown', outside: 'nameBox.outside' } as const;

export type Problem = keyof typeof PROBLEMS;

/** Where what the name box was given leads: the tab and the query of the cells' address. */
type Going = { tab: string; query: string } | { problem: Problem };

/** The selected cells: a cell written in by its own, however many it spans, else the cells
 * chosen, else the whole table chosen; `cells` where it is not the table. */
function selectedOf(context: Context): { target: Target; rect: Rect; cells: boolean } | null {
  const target = targetOf(context.view);
  if (!target) return null;
  const one = !target.range && cellOf(context.view) !== null;
  const cells = one || target.range;
  const laid = one
    ? { ...target.rect, bottom: target.rect.top, right: target.rect.left }
    : target.rect;
  return { target, rect: target.table.numbered(laid) ?? laid, cells };
}

export function shownOf(context: Context): string {
  const selected = selectedOf(context);
  return selected ? placeText(selected.target.table.lines?.name || null, selected.rect) : '';
}

/** The query of the address of cells of a table of the tab the editor shows. */
function queryIn(here: TableView, table: string, name: string | null, rect: Rect): string {
  const first = tableIn(here.outer.state.doc, here.spec.grids, null, null) === table;
  return cellQuery(addressOf(rect), { id: table, name, first });
}

/** The query that leads to the selected cells, null where no cells are selected. */
export function selectedQuery(context: Context): string | null {
  const selected = selectedOf(context);
  if (!selected?.cells) return null;
  const { table } = selected.target;
  return queryIn(table, table.node.attrs.id, table.lines?.name || null, selected.rect);
}

/** Where the address, the table's name and address, or the defined name written leads from the
 * table of `target`, in the tab `tab` is. */
export async function goingTo(target: Target, tab: string | null, written: string): Promise<Going> {
  const here = target.table;
  const { grids } = here.spec;
  const own = here.node.attrs.id as string;
  const pointed = pointedAt(written);
  if (!pointed || tab === null) return { problem: 'unknown' };
  let table = own;
  let rect: Rect | null = null;
  if ('name' in pointed) {
    const where = await grids.where(pointed.name, own);
    if (!where) return { problem: 'unknown' };
    [table, rect] = [where.table, rectOfAddress(where.address)];
  } else if (pointed.table !== null) {
    const named = grids.named(pointed.table);
    if (!named) return { problem: 'unknown' };
    [table, rect] = [named.table, pointed.rect];
  } else rect = pointed.rect;
  const found = grids.table(table);
  const size = table === own ? here.layout : found;
  if (!rect || !size) return { problem: 'unknown' };
  const plain = (table === own ? here.lines : grids.grid(table))?.plain ?? true;
  if ((plain && rect.bottom >= size.rows) || rect.right >= size.cols) return { problem: 'outside' };
  const name = (table === own ? here.lines?.name : found?.name) || null;
  if (table === own || found?.tab === tab) return { tab, query: queryIn(here, table, name, rect) };
  if (!found?.tab) return { problem: 'unknown' };
  const query = cellQuery(addressOf(rect), { id: table, name, first: found.only });
  return { tab: found.tab, query };
}

let box: HTMLInputElement | null = null;

/** Keeps the name box the toolbar shows, for `focusNameBox`; what it returns lets go of it. */
export function holdNameBox(element: HTMLInputElement | null): () => void {
  box = element;
  return () => {
    if (box === element) box = null;
  };
}

/** The name box focused where the toolbar shows it; false where the toolbar has no room for it. */
export function focusNameBox(): boolean {
  if (!box?.checkVisibility({ visibilityProperty: true })) return false;
  box.focus();
  return true;
}

/** The name box's width in pixels, and the least it narrows to on a bar that runs short. */
export const NAME_BOX = { full: 144, least: 80 };
