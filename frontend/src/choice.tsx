import {
  ArrowDown,
  ArrowUp,
  CheckCheck,
  ChevronDown,
  FlipVertical2,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  Fragment,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type HTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { between } from './explorer';
import { useI18n } from './i18n';
import { ContextMenuArea, Menu, MenuItem, MenuSeparator } from './menu';
import { scrollerOf, steady, useLongPress } from './press';
import { SearchField } from './searchField';
import { IconButton } from './controls';

/** What the element that opens a row takes: a long press or a Ctrl-click starts the choice, a click
    or Space then adds to it, Shift a range. */
let toggled: EventTarget | null = null;
let opening = false;

export function rowOpener(
  press: ReturnType<typeof useLongPress>[0],
  pressed: () => boolean,
  many: number,
  toggle: (range: boolean) => void,
) {
  return {
    ...press(() => toggle(false)),
    draggable: false,
    onClick: (event: MouseEvent) => {
      if (opening) return;
      if (event.detail > 1 || pressed()) {
        event.preventDefault();
        return;
      }
      const choosing = many > 0 || event.ctrlKey || event.metaKey;
      toggled = choosing ? event.currentTarget : null;
      if (!choosing) return;
      event.preventDefault();
      steady(event.currentTarget, () => toggle(event.shiftKey));
    },
    onDoubleClick: (event: MouseEvent<HTMLElement>) => {
      if (toggled !== event.currentTarget) return;
      toggled = null;
      opening = true;
      event.currentTarget.click();
      opening = false;
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== ' ') return;
      event.preventDefault();
      toggle(event.shiftKey);
    },
  };
}

/** The keys of a list being chosen from. A menu or dialog opened from the list sends its keys here
    through its portal, and a field keeps its own. */
export function choiceKeys(
  event: KeyboardEvent,
  many: number,
  { clear, all, remove }: { clear: () => void; all: () => void; remove?: () => void },
) {
  const target = event.target as HTMLElement;
  if (!event.currentTarget.contains(target)) return;
  if (target.closest('input:not([type=checkbox]), textarea, select, [contenteditable]')) return;
  if (event.key === 'Escape' && many > 0) clear();
  if (event.key === 'Delete' && many > 0) remove?.();
  if (event.key === 'a' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    all();
  }
}

/** The rows chosen in a list: a long press or a Ctrl-click starts the choice, a click then adds to
    it, Shift a range; while nothing is chosen a click opens the row as before. */
export function useChoice<Id extends string | number>(ids: readonly Id[]) {
  const [picked, setPicked] = useState<ReadonlySet<Id>>(() => new Set());
  const [anchor, setAnchor] = useState<Id | null>(null);
  const [press, pressed] = useLongPress();
  const chosen = ids.filter((id) => picked.has(id));
  const many = chosen.length;
  const choose = (next: Iterable<Id>, from: Id | null = null) => {
    setPicked(new Set(next));
    setAnchor(from);
  };
  const toggle = (id: Id, range = false) => {
    const next = new Set(chosen);
    const on = !next.has(id);
    const reached = range && anchor !== null && ids.includes(anchor);
    for (const each of reached ? between([...ids], anchor, id) : [id]) {
      if (on) next.add(each);
      else next.delete(each);
    }
    choose(next, id);
  };
  return {
    chosen,
    many,
    anchor,
    has: (id: Id) => picked.has(id),
    choose,
    toggle,
    press,
    pressed,
    /** What the element that opens a row takes. */
    opener: (id: Id) => rowOpener(press, pressed, many, (range) => toggle(id, range)),
    onKeyDown: (event: KeyboardEvent, remove?: () => void) =>
      choiceKeys(event, many, { clear: () => choose([]), all: () => choose(ids), remove }),
    all: {
      every: many > 0 && many === ids.length,
      many,
      total: ids.length,
      onChange: () => choose(many > 0 && many === ids.length ? [] : ids),
      onAll: () => choose(ids),
      onInvert: () => choose(ids.filter((id) => !picked.has(id))),
      onClear: () => choose([]),
    } satisfies All,
  };
}

export type Choice<Id extends string | number> = ReturnType<typeof useChoice<Id>>;

export interface All {
  every: boolean;
  many: number;
  /** How many the whole list holds, which may be more than it has loaded. */
  total: number;
  onChange: () => void;
  onAll: () => void;
  onInvert: () => void;
  onClear: () => void;
}

/** The box that chooses every row or none, and its menu: all, the other ones, none. */
function SelectAll({
  every,
  many,
  total,
  onChange,
  onAll,
  onInvert,
  onClear,
  more,
}: All & { more?: ReactNode }) {
  const { t, formatNumber } = useI18n();
  return (
    <>
      <input
        type="checkbox"
        checked={every}
        ref={(box) => {
          if (box) box.indeterminate = many > 0 && !every;
        }}
        onChange={onChange}
        aria-label={t('explorer.selectAll')}
        className="align-middle"
      />
      <Menu
        align="start"
        trigger={
          <IconButton label={t('explorer.selectMenu')}>
            <ChevronDown size={16} aria-hidden />
          </IconButton>
        }
      >
        <MenuItem
          icon={CheckCheck}
          label={`${t('explorer.selectAll')} (${formatNumber(total)})`}
          onSelect={onAll}
        />
        {more}
        <MenuItem icon={FlipVertical2} label={t('explorer.invert')} onSelect={onInvert} />
        <MenuSeparator />
        <MenuItem icon={X} label={t('explorer.clear')} disabled={many === 0} onSelect={onClear} />
      </Menu>
    </>
  );
}

function ChosenCount({ many }: { many: number }) {
  const { t, formatNumber } = useI18n();
  return (
    <span className="ml-auto pr-2 text-sm whitespace-nowrap text-muted">
      {t('explorer.selected')}: {formatNumber(many)}
    </span>
  );
}

/** The bar atop a list while rows are chosen: all or none, what can be done to them, how many. It
    stays in sight while the list scrolls; `over` lays it on the table's head instead of above. */
export function ChoiceBar({
  all,
  more,
  above,
  over = false,
  children,
}: {
  all: All;
  more?: ReactNode;
  above?: ReactNode;
  over?: boolean;
  children: ReactNode;
}) {
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const scroller = scrollerOf(bar.current!);
    // A browser keeps a sticky element clear of its scroller's padding, and rows would show there.
    if (scroller) bar.current!.style.top = `-${getComputedStyle(scroller).paddingTop}`;
  }, []);
  return (
    <div
      ref={bar}
      data-choice-bar
      onClick={(event) => event.stopPropagation()}
      className={`sticky top-0 z-20 bg-surface ${over ? '-mb-10' : ''}`}
    >
      {above}
      <div
        className={`flex items-center gap-1 border-b border-line ${over ? 'h-10 pl-3' : 'min-h-10 flex-wrap py-1 pl-2'}`}
      >
        <SelectAll {...all} more={more} />
        {children}
        <ChosenCount many={all.many} />
      </div>
    </div>
  );
}

/** One thing a row or the rows chosen can have done, as the bar's button and the row's menu item. */
export interface RowAction {
  icon: LucideIcon;
  label: string;
  disabled?: boolean;
  onSelect: () => void;
}

export function ActionButtons({ actions }: { actions: RowAction[] }) {
  return actions.map(({ icon: Icon, label, disabled, onSelect }) => (
    <IconButton label={label} key={label} disabled={disabled} onClick={onSelect}>
      <Icon size={16} aria-hidden />
    </IconButton>
  ));
}

export function ActionItems({ actions }: { actions: RowAction[] }) {
  return actions.map((action) => <MenuItem key={action.label} {...action} />);
}

export function ChoiceBox({
  checked,
  onToggle,
  disabled = false,
  className = '',
}: {
  checked: boolean;
  onToggle: (range: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  const { t } = useI18n();
  return (
    <input
      type="checkbox"
      checked={checked}
      disabled={disabled}
      onChange={(event) => {
        const range = (event.nativeEvent as globalThis.MouseEvent).shiftKey;
        steady(event.currentTarget.closest('li, tr') ?? event.currentTarget, () => onToggle(range));
      }}
      onClick={(event) => event.stopPropagation()}
      aria-label={t('explorer.select')}
      className={`shrink-0 ${className}`}
    />
  );
}

/** What a list needs of the rows being chosen: `useChoice` gives it, and a list that chooses on
    the server too (all the folder's mail) gives its own. */
export interface Chooser<Id extends string | number> {
  many: number;
  has: (id: Id) => boolean;
  toggle: (id: Id, range?: boolean) => void;
  opener: (id: Id) => ReturnType<typeof rowOpener>;
  onKeyDown: (event: KeyboardEvent, remove?: () => void) => void;
  all: All;
}

/** What a row of a `ChoiceList` is given to draw itself. */
export interface ChoiceRow {
  picked: boolean;
  /** Whether rows are being chosen, so the row hides what acts on itself alone. */
  choosing: boolean;
  /** What the element that opens the row takes. */
  opener: ReturnType<typeof rowOpener>;
}

type Shape = 'rows' | 'tiles' | 'table';

const ORDER = 'application/x-ponistra-order';

/** The rows a list's user puts in their own order, each within its group: dragged with a mouse,
    the rows chosen together, or moved by a step from the bar and the row's menu. */
function useOrder<Id extends string | number>(
  groups: readonly (readonly Id[])[],
  onOrder: ((ids: Id[]) => void) | undefined,
) {
  const { t } = useI18n();
  const held = useRef<Id[]>([]);
  const [landing, setLanding] = useState<{ id: Id; after: boolean } | null>(null);
  const groupOf = (id: Id) => groups.find((group) => group.includes(id))!;
  const place = (ids: Id[], at: number) => {
    const group = groupOf(ids[0]);
    const rest = group.filter((id) => !ids.includes(id));
    const next = [...rest.slice(0, at), ...ids, ...rest.slice(at)];
    if (next.some((id, index) => id !== group[index]))
      onOrder!(groups.flatMap((each) => (each === group ? next : each)));
  };
  const end = () => {
    held.current = [];
    setLanding(null);
  };
  const step = (ids: Id[], by: -1 | 1): (() => void) | null => {
    const group = groupOf(ids[0]);
    if (!ids.every((id) => group.includes(id))) return null;
    const edge = group.indexOf(by < 0 ? ids[0] : ids.at(-1)!);
    const at = group.slice(0, edge).filter((id) => !ids.includes(id)).length + by;
    return at < 0 || at > group.length - ids.length ? null : () => place(ids, at);
  };
  return {
    landing,
    actions: (ids: Id[]): RowAction[] => {
      if (!onOrder || ids.length === 0) return [];
      const [up, down] = [step(ids, -1), step(ids, 1)];
      return [
        { icon: ArrowUp, label: t('tab.up'), disabled: !up, onSelect: () => up?.() },
        { icon: ArrowDown, label: t('tab.down'), disabled: !down, onSelect: () => down?.() },
      ];
    },
    row: (id: Id, chosen: Id[]) =>
      onOrder && {
        draggable: matchMedia('(pointer: fine)').matches,
        onDragStart: (event: DragEvent) => {
          const group = groupOf(id);
          held.current = chosen.includes(id) ? chosen.filter((each) => group.includes(each)) : [id];
          event.dataTransfer.clearData();
          event.dataTransfer.setData(ORDER, String(id));
          event.dataTransfer.effectAllowed = 'move';
        },
        onDragEnd: end,
        onDragOver: (event: DragEvent) => {
          if (held.current.length === 0) return;
          const box = event.currentTarget.getBoundingClientRect();
          const after = event.clientY > box.top + box.height / 2;
          const lands = groupOf(id).includes(held.current[0]) && !held.current.includes(id);
          setLanding((now) =>
            !lands ? null : now?.id === id && now.after === after ? now : { id, after },
          );
        },
      },
    // The list takes the drop, so one between two rows lands where its line shows.
    list: onOrder && {
      onDragOver: (event: DragEvent) => {
        if (held.current.length === 0 || !landing) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
      },
      onDragLeave: (event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setLanding(null);
      },
      onDrop: (event: DragEvent) => {
        const ids = held.current;
        end();
        if (ids.length === 0 || !landing) return;
        event.preventDefault();
        const rest = groupOf(landing.id).filter((id) => !ids.includes(id));
        place(ids, rest.indexOf(landing.id) + Number(landing.after));
      },
    },
  };
}

/** What opens a row held out of the choice: a click opens it while nothing is chosen, and does
    nothing while rows are. */
function heldOpener(choosing: boolean): ChoiceRow['opener'] {
  return {
    ...STILL,
    onClick: (event: MouseEvent) => {
      if (choosing || event.ctrlKey || event.metaKey) event.preventDefault();
    },
  };
}

const STILL: ChoiceRow['opener'] = {
  draggable: false,
  onClick: () => {},
  onDoubleClick: () => {},
  onKeyDown: () => {},
  onPointerDown: () => {},
  onPointerMove: () => {},
  onPointerUp: () => {},
  onPointerCancel: () => {},
  onContextMenu: () => {},
};

const SHAPES: Record<Shape, { list: string; row: string; box: string }> = {
  rows: { list: 'flex flex-col', row: 'flex min-w-0 items-center', box: 'ml-2' },
  tiles: { list: 'grid', row: 'relative', box: 'absolute right-3 bottom-3 z-10' },
  table: { list: 'w-full', row: '', box: '' },
};

/** A list whose rows are chosen the way every list's are: a long press or a Ctrl-click starts the
    choice, a click adds to it, Shift a range, Ctrl+A, Escape and Delete as keys; the bar of what
    can be done stands atop it, and a right click or long press opens a row's menu, acting on the
    rows chosen where the row is one of them. A row gives only what it shows and what it does. */
export function ChoiceList<T, Id extends string | number>({
  items: every,
  idOf,
  choice: given,
  label,
  shape = 'rows',
  className = '',
  rowClass = '',
  head,
  lead,
  groupOf,
  groupLabel,
  groupProps,
  heading,
  boxClass,
  choosable,
  held,
  actions,
  menu,
  bar,
  above,
  more,
  onRemove,
  onOrder,
  onMenuOpen,
  whole = false,
  search,
  children,
}: {
  items: readonly T[];
  idOf: (item: T) => Id;
  /** The choice where the page acts on it itself, as clearing it once a change is made. */
  choice?: Chooser<Id>;
  label: string;
  shape?: Shape;
  className?: string;
  rowClass?: string | ((item: T, picked: boolean) => string);
  /** A table's header cells. */
  head?: ReactNode;
  /** Rows at the list's head that are not chosen, as the folders over a folder's items. */
  lead?: ReactNode;
  /** The group a row falls in, the rows of a group following each other, each group a list of
      its own under its heading, all chosen from together; a group without a label stands as the
      list itself. A table keeps its groups in one table, each a row group under a heading row,
      so that their columns line up. */
  groupOf?: (item: T) => string;
  groupLabel?: (group: string) => string | null;
  /** What a group's section takes besides, as the handlers of a drop onto it and their look. */
  groupProps?: (group: string) => HTMLAttributes<HTMLElement>;
  heading?: (group: string) => ReactNode;
  boxClass?: string;
  /** Whether a row can be chosen; one that cannot, as a holiday among the events, only shows. */
  choosable?: (item: T) => boolean;
  /** Whether a row that opens and has its menu is held out of the choice, its box disabled, as
      what another row acts for. */
  held?: (item: T) => boolean;
  /** What can be done to the rows chosen, or to the row whose menu is opened. */
  actions?: (on: T[]) => RowAction[];
  /** The row menu's items before its actions. */
  menu?: (on: T[], item: T) => ReactNode;
  /** The bar's controls before its actions. */
  bar?: (chosen: T[]) => ReactNode;
  above?: ReactNode;
  more?: ReactNode;
  onRemove?: (chosen: T[]) => void;
  /** Given, the user puts the rows of a list of rows in their own order, each within its group;
      it takes every row's id in the new order. */
  onOrder?: (ids: Id[]) => void;
  onMenuOpen?: (item: T, event: MouseEvent) => void;
  /** Whether the whole row is what opens it, where it holds no link or button of its own. */
  whole?: boolean;
  /** A search field over the list: what each row is found by, a part of any of it matching, and
      the list's own filters beside the field. */
  search?: { label: string; of: (item: T) => string[]; filters?: ReactNode };
  children: (item: T, row: ChoiceRow) => ReactNode;
}) {
  const [query, setQuery] = useState('');
  const sought = query.trim().toLowerCase();
  const items =
    search && sought
      ? every.filter((item) => search.of(item).some((each) => each.toLowerCase().includes(sought)))
      : every;
  const free = (item: T) => (choosable?.(item) ?? true) && !held?.(item);
  const own = useChoice(items.filter(free).map(idOf));
  const choice = given ?? own;
  const chosen = items.filter((item) => free(item) && choice.has(idOf(item)));
  const chosenIds = chosen.map(idOf);
  const choosing = choice.many > 0;
  const segments: { group: string | null; items: T[] }[] = [];
  for (const item of items) {
    const group = groupOf?.(item) ?? null;
    const last = segments.at(-1);
    if (last && last.group === group) last.items.push(item);
    else segments.push({ group, items: [item] });
  }
  const order = useOrder(
    segments.map((segment) => segment.items.map(idOf)),
    onOrder,
  );
  const actionsOf = (on: T[]) => [...order.actions(on.map(idOf)), ...(actions?.(on) ?? [])];
  const look = SHAPES[shape];
  const Row = shape === 'table' ? 'tr' : 'li';
  const rowOf = (item: T) => {
    const id = idOf(item);
    if (choosable && !choosable(item))
      return (
        <Row
          key={id}
          className={`${look.row} ${typeof rowClass === 'function' ? rowClass(item, false) : rowClass}`}
        >
          {shape === 'table' && choosing && <td />}
          {children(item, { picked: false, choosing, opener: STILL })}
        </Row>
      );
    const kept = held?.(item) ?? false;
    const picked = !kept && choice.has(id);
    const opener = kept ? heldOpener(choosing) : choice.opener(id);
    const on = picked ? chosen : [item];
    const entries = (
      <>
        {menu?.(on, item)}
        {!kept && <ActionItems actions={actionsOf(on)} />}
      </>
    );
    const box = choosing && (
      <ChoiceBox
        checked={picked}
        disabled={kept}
        onToggle={(range) => choice.toggle(id, range)}
        className={boxClass ?? look.box}
      />
    );
    const style = typeof rowClass === 'function' ? rowClass(item, picked) : rowClass;
    return (
      <ContextMenuArea
        key={id}
        items={entries}
        onOpen={onMenuOpen ? (event) => onMenuOpen(item, event) : undefined}
      >
        <Row
          {...(whole ? { ...opener, tabIndex: 0 } : {})}
          {...order.row(id, chosenIds)}
          data-chosen={picked || undefined}
          className={`${look.row} ${onOrder ? 'relative' : ''} select-none [-webkit-touch-callout:none] ${typeof rowClass === 'function' ? '' : picked ? 'bg-selected' : 'hover:bg-hover'} ${style}`}
        >
          {shape === 'table' ? box && <td className="w-8 pl-2">{box}</td> : box}
          {children(item, { picked, choosing, opener })}
          {order.landing?.id === id && (
            <span
              aria-hidden
              className={`pointer-events-none absolute inset-x-0 h-0.5 rounded bg-focus ${order.landing.after ? '-bottom-px' : '-top-px'}`}
            />
          )}
        </Row>
      </ContextMenuArea>
    );
  };
  const listOf = (rows: readonly T[], name: string, first: boolean) =>
    shape === 'table' ? (
      <table aria-label={name} className={`${look.list} ${className}`}>
        {head && (
          <thead>
            <tr>
              {choosing && <th className="w-8" />}
              {head}
            </tr>
          </thead>
        )}
        <tbody>
          {first && lead}
          {rows.map(rowOf)}
        </tbody>
      </table>
    ) : (
      <ul aria-label={name} className={`${look.list} ${className}`}>
        {first && lead}
        {rows.map(rowOf)}
      </ul>
    );
  const searched = search && (
    <div className="flex flex-wrap items-end gap-2 pb-2">
      <SearchField label={search.label} value={query} onChange={setQuery} />
      {search.filters}
    </div>
  );
  return (
    <div
      className="flex min-h-0 min-w-0 flex-col"
      {...order.list}
      onKeyDown={(event) =>
        choice.onKeyDown(event, onRemove && chosen.length > 0 ? () => onRemove(chosen) : undefined)
      }
    >
      {searched}
      {choosing && (
        <ChoiceBar all={choice.all} above={above} more={more}>
          {bar?.(chosen)}
          <ActionButtons actions={actionsOf(chosen)} />
        </ChoiceBar>
      )}
      {groupOf && shape === 'table' ? (
        <table aria-label={label} className={`${look.list} ${className}`}>
          {head && (
            <thead>
              <tr>
                {choosing && <th className="w-8" />}
                {head}
              </tr>
            </thead>
          )}
          {segments.map(({ group, items: rows }, at) => {
            const name = groupLabel!(group!);
            const shown = heading?.(group!);
            return (
              <tbody key={group} {...groupProps?.(group!)} aria-label={name ?? undefined}>
                {name !== null && shown && (
                  <tr>
                    {/* A colSpan past the last column spans the row whatever the head holds. */}
                    <th colSpan={1000} scope="rowgroup" className="pt-3">
                      {shown}
                    </th>
                  </tr>
                )}
                {at === 0 && lead}
                {rows.map(rowOf)}
              </tbody>
            );
          })}
        </table>
      ) : groupOf ? (
        <div className="flex flex-col gap-4">
          {segments.map(({ group, items: rows }, at) => {
            const name = groupLabel!(group!);
            if (name === null)
              return <Fragment key={group}>{listOf(rows, label, at === 0)}</Fragment>;
            const { className: look = '', ...props } = groupProps?.(group!) ?? {};
            return (
              <section
                key={group}
                {...props}
                aria-label={name}
                className={`flex min-w-0 flex-col gap-1 ${look}`}
              >
                {heading?.(group!)}
                {listOf(rows, name, at === 0)}
              </section>
            );
          })}
        </div>
      ) : (
        listOf(items, label, true)
      )}
    </div>
  );
}
