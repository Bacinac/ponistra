import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  ChartColumn,
  Ellipsis,
  FileText,
  Image,
  ListTree,
  PanelBottom,
  PanelTop,
  Plus,
  RectangleHorizontal,
  Table2,
  type LucideIcon,
} from 'lucide-react';
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { useI18n } from '../i18n';
import { shortcutLabel } from '../keys';
import { Menu, MenuItem, MenuSeparator, MenuSub } from '../menu';
import type { Context, EditorCommand, Group, Where } from './command';
import {
  available,
  commandOf,
  inGroup,
  labelOf,
  layoutCommands,
  perform,
  PLACED_GROUPS,
  refocus,
  styleCommands,
  whereOf,
} from './commands';
import type { Undo } from './history';
import { inList } from './lists';
import { NAME_BOX, NameBox } from './NameBox';
import { hasProposals } from './proposals';
import { Button, IconButton } from '../controls';

function useHistory(history: Undo): void {
  const [, setVersion] = useState(0);
  useEffect(() => history.subscribe(() => setVersion((version) => version + 1)), [history]);
}

export function run(command: EditorCommand, context: Context): void {
  if (perform(command, context)) refocus(context);
}

export function titled(label: string, keys?: readonly string[]): string {
  return keys?.length ? `${label} (${shortcutLabel(keys[0])})` : label;
}

function CommandButton({ command, context }: { command: EditorCommand; context: Context }) {
  const { t } = useI18n();
  const label = labelOf(command, t);
  return (
    <IconButton
      narrow
      label={label}
      title={titled(label, command.keys)}
      aria-pressed={command.active?.(context)}
      disabled={!available(command, context)}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => run(command, context)}
      className="aria-pressed:bg-selected aria-pressed:text-accent"
    >
      <command.icon size={16} aria-hidden />
    </IconButton>
  );
}

const PICKER = { rows: 8, columns: 10 };
const STEPS: Record<string, [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};

function SizePicker({ onPick }: { onPick: (rows: number, columns: number) => void }) {
  const { formatNumber } = useI18n();
  const [size, setSize] = useState({ rows: 1, columns: 1 });
  const grid = useRef<HTMLDivElement>(null);
  const named = (rows: number, columns: number) =>
    `${formatNumber(columns)} × ${formatNumber(rows)}`;

  function move(event: KeyboardEvent, rows: number, columns: number) {
    const step = STEPS[event.key];
    if (!step) return;
    const [row, column] = [rows + step[0], columns + step[1]];
    // Left from the first column is left to the menu, which closes the submenu there.
    if (column < 1) return;
    event.preventDefault();
    event.stopPropagation();
    grid.current?.querySelector<HTMLElement>(`[data-size="${row}:${column}"]`)?.focus();
  }

  return (
    <div className="flex flex-col gap-1 p-1">
      <div ref={grid} className="grid grid-cols-10 gap-0.5">
        {Array.from({ length: PICKER.rows }, (_, r) =>
          Array.from({ length: PICKER.columns }, (_, c) => {
            const [rows, columns] = [r + 1, c + 1];
            const within = rows <= size.rows && columns <= size.columns;
            return (
              <DropdownMenu.Item
                key={`${rows}:${columns}`}
                data-size={`${rows}:${columns}`}
                aria-label={named(rows, columns)}
                onFocus={() => setSize({ rows, columns })}
                onKeyDown={(event) => move(event, rows, columns)}
                onSelect={() => onPick(rows, columns)}
                className={`size-4 rounded-sm border outline-none ${within ? 'border-focus bg-selected' : 'border-line'}`}
              />
            );
          }),
        )}
      </div>
      <p className="text-center text-sm text-muted">{named(size.rows, size.columns)}</p>
    </div>
  );
}

export function CommandItem({
  command,
  label,
  context,
}: {
  command: EditorCommand;
  label: string;
  context: Context;
}) {
  const { t } = useI18n();
  const disabled = !available(command, context);
  if (command.sub) {
    return (
      <MenuSub
        icon={command.icon}
        label={label}
        disabled={disabled}
        hint={disabled && command.why ? t(command.why) : undefined}
      >
        {(typeof command.sub === 'string' ? [command.sub] : command.sub)
          .map(inGroup)
          .map((commands, at) => (
            <Fragment key={at}>
              {at > 0 && <MenuSeparator />}
              {commands.map((each) => (
                <CommandItem
                  key={each.id}
                  command={each}
                  label={each.sample ?? t(each.detail ?? each.label)}
                  context={context}
                />
              ))}
            </Fragment>
          ))}
      </MenuSub>
    );
  }
  return command.sized ? (
    <MenuSub icon={command.icon} label={label} disabled={disabled}>
      <SizePicker onPick={(rows, columns) => command.sized!(context, rows, columns)} />
    </MenuSub>
  ) : (
    <MenuItem
      icon={command.icon}
      swatch={command.swatch}
      label={label}
      shortcut={command.keys && shortcutLabel(command.keys[0])}
      disabled={disabled}
      hint={disabled && command.why ? t(command.why) : undefined}
      checked={command.active?.(context)}
      onSelect={() => run(command, context)}
    />
  );
}

function CommandMenu({
  group,
  label,
  icon: Icon,
  labelled = false,
  context,
}: {
  /** Several groups follow one another between separators. */
  group: Group | readonly Group[];
  label: string;
  icon: LucideIcon;
  labelled?: boolean;
  context: Context;
}) {
  const { t } = useI18n();
  const groups = (typeof group === 'string' ? [group] : group).map(inGroup);
  const commands = groups.flat();
  const disabled = !commands.some((command) => available(command, context));
  return (
    <Menu
      onCloseFocus={() => refocus(context)}
      trigger={
        labelled ? (
          <Button tone="quiet" title={label} disabled={disabled}>
            <Icon size={16} aria-hidden />
            {label}
          </Button>
        ) : (
          <IconButton narrow label={label} disabled={disabled}>
            <Icon size={16} aria-hidden />
          </IconButton>
        )
      }
    >
      {groups.map((commands, at) => (
        <Fragment key={at}>
          {at > 0 && <MenuSeparator />}
          {commands.map((command) => (
            <CommandItem
              key={command.id}
              command={command}
              label={command.sample ?? t(command.detail ?? command.label)}
              context={context}
            />
          ))}
        </Fragment>
      ))}
    </Menu>
  );
}

const separator = <span aria-hidden className="mx-1 h-5 w-px bg-line" />;

const PLACED: Record<Exclude<Where, 'text'>, LucideIcon> = {
  table: Table2,
  image: Image,
  pdf: FileText,
  chart: ChartColumn,
  note: PanelBottom,
  part: PanelTop,
};

interface Segment {
  key: string;
  /** A function where the segment narrows on a row that runs short. */
  node: ReactNode | ((narrow: boolean) => ReactNode);
  commands: EditorCommand[];
  /** Of the place the user is in, so it stays in the row while the others go under ⋯. */
  kept?: boolean;
  /** When it goes under ⋯ on a row that runs short, the lowest first. */
  leaves?: number;
  /** The pixels it gives up narrowed, before any segment goes under ⋯. */
  narrows?: number;
}

interface Fit {
  /** The segments in the row, null where all are. */
  shown: Set<number> | null;
  narrow: boolean;
}

/** The ⋯ segment: its separator and a narrow IconButton. */
const MORE_WIDTH = 37;
const WIDE = '(min-width: 48rem)';

function useWide(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = matchMedia(WIDE);
      query.addEventListener('change', changed);
      return () => query.removeEventListener('change', changed);
    },
    () => matchMedia(WIDE).matches,
  );
}

const sum = (widths: number[]) => widths.reduce((total, width) => total + width, 0);

/** Which segments fit in the row: all if they do; else all with those that narrow narrowed; else
 * the others go under ⋯ by `leaves`, those kept last, and any that fits again comes back. */
function useFit(row: RefObject<HTMLDivElement | null>, segments: Segment[]): Fit {
  const layout = segments.map((segment) => `${segment.key}${segment.kept ? '!' : ''}`).join();
  const latest = useRef(segments);
  latest.current = segments;
  const [fit, setFit] = useState('');
  useLayoutEffect(() => {
    const element = row.current!;
    const measure = () => {
      const all = latest.current;
      const gives = all.map((segment) => segment.narrows ?? 0);
      const least = [...element.querySelectorAll<HTMLElement>(':scope > [data-segment]')].map(
        (segment, at) => segment.offsetWidth - ('narrow' in segment.dataset ? 0 : gives[at]),
      );
      const room = element.clientWidth;
      if (sum(least) + sum(gives) <= room) return setFit('');
      if (sum(least) <= room) return setFit('narrow');
      const rank = (at: number) => (all[at].kept ? Infinity : (all[at].leaves ?? 0));
      const order = [...least.keys()].sort((a, b) => rank(a) - rank(b) || b - a);
      const shown = new Set(least.keys());
      const left: number[] = [];
      let used = MORE_WIDTH + sum(least);
      for (const at of order) {
        if (used <= room) break;
        shown.delete(at);
        left.unshift(at);
        used -= least[at];
      }
      for (const at of left) {
        if (used + least[at] > room) continue;
        shown.add(at);
        used += least[at];
      }
      setFit(`narrow ${[...shown].sort((a, b) => a - b).join()}`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [row, layout]);
  return useMemo(() => {
    const [narrow, shown] = fit.split(' ');
    return {
      narrow: narrow === 'narrow',
      shown: shown === undefined ? null : new Set(shown ? shown.split(',').map(Number) : []),
    };
  }, [fit]);
}

export function Toolbar({ context }: { context: Context }) {
  const { t } = useI18n();
  useHistory(context.history);
  const row = useRef<HTMLDivElement>(null);
  const wide = useWide();
  const buttons = (group: Group) =>
    inGroup(group).map((command) => (
      <CommandButton key={command.id} command={command} context={context} />
    ));
  const styles = [...inGroup('style'), ...styleCommands(context.styling)];
  const style = styles.find((command) => command.active?.(context));
  const alignments = inGroup('align');
  const alignment = alignments.find((command) => command.active?.(context)) ?? alignments[0];
  const forms = inList(context.view.state, 'bullet') ? 'bulletForm' : 'numberForm';
  const where = whereOf(context);
  const reviewing = hasProposals(context.view.state);
  const review = inGroup('review').filter((command) => reviewing || available(command, context));
  const layouts = context.slides ? layoutCommands(context.slides) : [];
  const layout = layouts.find((command) => command.active?.(context));
  const segments: Segment[] = [
    ...(where === 'table' && wide
      ? [
          {
            key: 'nameBox',
            node: (narrow: boolean) => <NameBox context={context} narrow={narrow} />,
            commands: [commandOf('table.goTo')!],
            kept: true,
            narrows: NAME_BOX.full - NAME_BOX.least,
          },
        ]
      : []),
    { key: 'history', node: buttons('history'), commands: inGroup('history'), leaves: 1 },
    ...(context.slides
      ? [
          {
            key: 'slide',
            node: (
              <>
                <select
                  aria-label={t('commandGroup.slideLayout')}
                  value={layout?.id ?? ''}
                  disabled={!layouts.some((command) => available(command, context))}
                  onChange={(event) => {
                    const chosen = layouts.find((command) => command.id === event.target.value);
                    if (chosen) run(chosen, context);
                  }}
                  className="rounded px-2 py-1 text-sm hover:bg-hover disabled:opacity-40"
                >
                  {!layout && <option value="" hidden />}
                  {layouts.map((command) => (
                    <option key={command.id} value={command.id}>
                      {labelOf(command, t)}
                    </option>
                  ))}
                </select>
                {buttons('slide')}
                <CommandMenu
                  group="slideSize"
                  label={t('commandGroup.slideSize')}
                  icon={RectangleHorizontal}
                  context={context}
                />
              </>
            ),
            commands: [...layouts, ...inGroup('slide'), ...inGroup('slideSize')],
            leaves: 8,
          },
        ]
      : []),
    {
      key: 'style',
      node: (
        <select
          aria-label={t('editor.style')}
          value={style?.id ?? ''}
          disabled={!styles.some((command) => available(command, context) || command === style)}
          onChange={(event) => {
            const chosen = styles.find((command) => command.id === event.target.value);
            if (chosen) run(chosen, context);
          }}
          className="rounded px-2 py-1 text-sm hover:bg-hover disabled:opacity-40"
        >
          {!style && <option value="" hidden />}
          {styles.map((command) => (
            <option key={command.id} value={command.id}>
              {labelOf(command, t)}
            </option>
          ))}
        </select>
      ),
      commands: styles,
      leaves: 8,
    },
    { key: 'format', node: buttons('format'), commands: inGroup('format'), leaves: 5 },
    {
      key: 'color',
      node: (['color', 'highlight'] as const).map((group) => (
        <CommandMenu
          key={group}
          group={group}
          label={t(`commandGroup.${group}`)}
          icon={inGroup(group)[0].icon}
          context={context}
        />
      )),
      commands: [...inGroup('color'), ...inGroup('highlight')],
      leaves: 4,
    },
    {
      key: 'paragraph',
      node: (
        <>
          {buttons('list')}
          <CommandMenu
            group={[forms, 'numbering']}
            label={t('editor.listForm')}
            icon={ListTree}
            context={context}
          />
          <CommandMenu
            group="align"
            label={t('editor.align')}
            icon={alignment.icon}
            context={context}
          />
          {buttons('indent')}
        </>
      ),
      commands: [
        ...inGroup('list'),
        ...inGroup(forms),
        ...inGroup('numbering'),
        ...alignments,
        ...inGroup('indent'),
      ],
      leaves: 6,
    },
    {
      key: 'insert',
      node: (
        <CommandMenu
          group="insert"
          label={t('editor.insert')}
          icon={Plus}
          labelled
          context={context}
        />
      ),
      commands: inGroup('insert'),
      leaves: 7,
    },
    { key: 'comment', node: buttons('comment'), commands: inGroup('comment'), leaves: 3 },
    ...(review.some((command) => available(command, context))
      ? [
          {
            key: 'review',
            node: review.map((command) => (
              <CommandButton key={command.id} command={command} context={context} />
            )),
            commands: review,
            leaves: 2,
          },
        ]
      : []),
    ...(where === 'text'
      ? []
      : [
          {
            key: where,
            node: (
              <CommandMenu
                group={PLACED_GROUPS[where]}
                label={t(`commandGroup.${where}`)}
                icon={PLACED[where]}
                labelled
                context={context}
              />
            ),
            commands: PLACED_GROUPS[where].flatMap(inGroup),
            kept: true,
          },
        ]),
  ];
  const { shown, narrow } = useFit(row, segments);
  const hidden = segments.filter((_, index) => shown && !shown.has(index));
  const lead = segments.findIndex((_, index) => !shown || shown.has(index));
  return (
    <div
      ref={row}
      role="toolbar"
      aria-label={t('editor.toolbar')}
      className="relative flex min-w-0 flex-1 items-center"
    >
      {segments.map((segment, index) => (
        <div
          key={segment.key}
          data-segment
          data-narrow={(narrow && segment.narrows) || undefined}
          className={`flex shrink-0 items-center gap-0.5 ${!shown || shown.has(index) ? '' : 'invisible absolute'}`}
        >
          {index > 0 && (
            // Kept, not left out, at the row's start, so the segment's width stays what was measured.
            <span
              aria-hidden
              className={`mx-1 h-5 w-px bg-line ${index === lead ? 'invisible' : ''}`}
            />
          )}
          {typeof segment.node === 'function' ? segment.node(narrow) : segment.node}
        </div>
      ))}
      {hidden.length > 0 && (
        <div className="flex shrink-0 items-center">
          {separator}
          <Menu
            onCloseFocus={() => refocus(context)}
            trigger={
              <IconButton narrow label={t('editor.more')}>
                <Ellipsis size={16} aria-hidden />
              </IconButton>
            }
          >
            {hidden.map((segment, index) => (
              <Fragment key={segment.key}>
                {index > 0 && <MenuSeparator />}
                {segment.commands.map((command) => (
                  <CommandItem
                    key={command.id}
                    command={command}
                    label={labelOf(command, t)}
                    context={context}
                  />
                ))}
              </Fragment>
            ))}
          </Menu>
        </div>
      )}
    </div>
  );
}
