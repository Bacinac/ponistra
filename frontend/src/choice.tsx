import { CheckCheck, ChevronDown, FlipVertical2, X, type LucideIcon } from 'lucide-react';
import {
  Fragment,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { between } from './explorer';
import { useI18n } from './i18n';
import { ContextMenuArea, Menu, MenuItem, MenuSeparator } from './menu';
import { scrollerOf, steady, useLongPress } from './press';
import { iconButton } from './styles';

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
    through its portal, and a field and what stands under a row keep their own. */
export function choiceKeys(
  event: KeyboardEvent,
  many: number,
  { clear, all, remove }: { clear: () => void; all: () => void; remove?: () => void },
) {
  const target = event.target as HTMLElement;
  if (!event.currentTarget.contains(target)) return;
  const under = target.closest('[data-under]');
  if (under && event.currentTarget.contains(under)) return;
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
          <button
            type="button"
            aria-label={t('explorer.selectMenu')}
            title={t('explorer.selectMenu')}
            className={iconButton}
          >
            <ChevronDown size={16} aria-hidden />
          </button>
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
    <button
      key={label}
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onSelect}
      className={iconButton}
    >
      <Icon size={16} aria-hidden />
    </button>
  ));
}

export function ActionItems({ actions }: { actions: RowAction[] }) {
  return actions.map((action) => <MenuItem key={action.label} {...action} />);
}

export function ChoiceBox({
  checked,
  onToggle,
  className = '',
}: {
  checked: boolean;
  onToggle: (range: boolean) => void;
  className?: string;
}) {
  const { t } = useI18n();
  return (
    <input
      type="checkbox"
      checked={checked}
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
  items,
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
  actions,
  menu,
  bar,
  above,
  more,
  onRemove,
  onMenuOpen,
  whole = false,
  under,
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
  /** What can be done to the rows chosen, or to the row whose menu is opened. */
  actions?: (on: T[]) => RowAction[];
  /** The row menu's items before its actions. */
  menu?: (on: T[], item: T) => ReactNode;
  /** The bar's controls before its actions. */
  bar?: (chosen: T[]) => ReactNode;
  above?: ReactNode;
  more?: ReactNode;
  onRemove?: (chosen: T[]) => void;
  onMenuOpen?: (item: T, event: MouseEvent) => void;
  /** Whether the whole row is what opens it, where it holds no link or button of its own. */
  whole?: boolean;
  /** What a table shows under a row across its columns, apart from the row's choice and menu; a
      row under which nothing is drawn takes no place. */
  under?: (item: T) => ReactNode;
  children: (item: T, row: ChoiceRow) => ReactNode;
}) {
  const own = useChoice(items.filter((item) => choosable?.(item) ?? true).map(idOf));
  const choice = given ?? own;
  const chosen = items.filter((item) => (choosable?.(item) ?? true) && choice.has(idOf(item)));
  const choosing = choice.many > 0;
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
    const picked = choice.has(id);
    const opener = choice.opener(id);
    const on = picked ? chosen : [item];
    const entries = (
      <>
        {menu?.(on, item)}
        {actions && <ActionItems actions={actions(on)} />}
      </>
    );
    const box = choosing && (
      <ChoiceBox
        checked={picked}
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
          data-chosen={picked || undefined}
          className={`${look.row} select-none [-webkit-touch-callout:none] ${typeof rowClass === 'function' ? '' : picked ? 'bg-selected' : 'hover:bg-hover'} ${style}`}
        >
          {shape === 'table' ? box && <td className="w-8 pl-2">{box}</td> : box}
          {children(item, { picked, choosing, opener })}
        </Row>
      </ContextMenuArea>
    );
  };
  const tableRow = (item: T) =>
    under ? (
      <Fragment key={idOf(item)}>
        {rowOf(item)}
        <tr data-under className="border-t-0! has-[>td:empty]:hidden">
          <td colSpan={1000}>{under(item)}</td>
        </tr>
      </Fragment>
    ) : (
      rowOf(item)
    );
  const segments: { group: string | null; items: T[] }[] = [];
  for (const item of items) {
    const group = groupOf?.(item) ?? null;
    const last = segments.at(-1);
    if (last && last.group === group) last.items.push(item);
    else segments.push({ group, items: [item] });
  }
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
          {rows.map(tableRow)}
        </tbody>
      </table>
    ) : (
      <ul aria-label={name} className={`${look.list} ${className}`}>
        {first && lead}
        {rows.map(rowOf)}
      </ul>
    );
  return (
    <div
      className="flex min-h-0 min-w-0 flex-col"
      onKeyDown={(event) =>
        choice.onKeyDown(event, onRemove && chosen.length > 0 ? () => onRemove(chosen) : undefined)
      }
    >
      {choosing && (
        <ChoiceBar all={choice.all} above={above} more={more}>
          {bar?.(chosen)}
          {actions && <ActionButtons actions={actions(chosen)} />}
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
                {rows.map(tableRow)}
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
