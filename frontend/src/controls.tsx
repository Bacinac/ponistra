import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Check as Checked,
  Copy,
  CircleAlert,
  CircleCheck,
  CircleMinus,
  CirclePlay,
  CircleStop,
  LoaderCircle,
  TriangleAlert,
  Unplug,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type ChangeEvent,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type MouseEvent,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  type ThHTMLAttributes,
  Children,
  useEffect,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink, useSearchParams, type LinkProps } from 'react-router';
import { useI18n } from './i18n';
import {
  button,
  compactField,
  dangerButton,
  field,
  primaryButton,
  sideRow,
  smallField,
  softButton,
  TOUCH,
  TOUCH_SQUARE,
} from './styles';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> };

const ICON =
  'ponistra-command p-1.5 text-muted hover:bg-hover hover:text-ink disabled:opacity-40 aria-pressed:bg-selected aria-pressed:text-accent';

/** Where an icon's button stands: `corner` on a thumbnail's corner, which places it itself;
 * `accent` on an accent surface, such as one's own message; `handle` a round grip dragged over a
 * picture, placed by its caller's `style`; `ruler` the box in a ruler's corner, drawn with it. */
const PLACES = {
  handle:
    'absolute size-9 -translate-x-1/2 -translate-y-1/2 cursor-move touch-none rounded-full border-2 border-accent bg-raised/60',
  ruler: 'ponistra-tab-kind',
  corner:
    'absolute -top-1.5 -right-1.5 rounded-full border border-line bg-raised p-0.5 text-muted hover:text-ink',
  accent: `ponistra-command p-1.5 text-on-accent hover:bg-accent-hover ${TOUCH_SQUARE}`,
};

const TOUCH_NARROW = `${TOUCH} min-w-10 sm:min-w-7`;

/** `mini` is a small action beside a line's text, as tall as that text. */
const TONES = {
  plain: `${button} ${TOUCH}`,
  primary: `${primaryButton} ${TOUCH}`,
  danger: `${dangerButton} ${TOUCH}`,
  quiet: `inline-flex items-center gap-1.5 text-sm ${ICON} ${TOUCH}`,
  soft: `${softButton} ${TOUCH}`,
  mini: 'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted hover:bg-hover hover:text-ink disabled:opacity-60',
};

function join(...classes: (string | false | undefined)[]) {
  return classes.filter(Boolean).join(' ');
}

const PRESSED = 'aria-pressed:bg-selected';

/** A button of an action, `aria-pressed` when it is on. `busy` replaces its label with the progress while the action runs. */
export function Button({
  tone = 'plain',
  busy,
  type = 'button',
  className,
  children,
  ...rest
}: ButtonProps & { tone?: keyof typeof TONES; busy?: string | false }) {
  return (
    <button type={type} className={join(TONES[tone], PRESSED, className)} {...rest}>
      {busy && <LoaderCircle size={16} aria-hidden className="animate-spin" />}
      {busy || children}
    </button>
  );
}

/** A button that shows only its icon; `label` is what it is called for a screen reader and on
 * hover, `aria-pressed` marks one that is on. `narrow` is for a row of many, where a pointer's
 * button is 28 px wide; `place` is for a surface of its own (`PLACES`). */
export function IconButton({
  label,
  narrow,
  place,
  className,
  type = 'button',
  ...rest
}: ButtonProps & { label: string; narrow?: boolean; place?: keyof typeof PLACES }) {
  const { on, bubble } = useBubble(label);
  // A disabled button hears no pointer, so a reason it says while disabled stays in `title`.
  const own = rest.title !== undefined;
  return (
    <>
      <button
        type={type}
        aria-label={label}
        className={join(
          place ? PLACES[place] : join(ICON, narrow ? TOUCH_NARROW : TOUCH_SQUARE),
          className,
        )}
        {...rest}
        {...(own ? {} : chained(on, rest))}
      />
      {!own && bubble}
    </>
  );
}

/** A link that shows only its icon: to a route of the app with `to`, elsewhere with `href`. */
export function IconLink({
  label,
  className,
  ...rest
}: (LinkProps | (AnchorHTMLAttributes<HTMLAnchorElement> & { href: string })) & {
  label: string;
}) {
  const { on, bubble } = useBubble(label);
  const shown = {
    'aria-label': label,
    className: join('inline-flex items-center justify-center', ICON, TOUCH_SQUARE, className),
  };
  return (
    <>
      {'to' in rest ? (
        <Link {...shown} {...rest} {...chained(on, rest)} />
      ) : (
        <a {...shown} {...rest} {...chained(on, rest)} />
      )}
      {bubble}
    </>
  );
}

/** A link in running text or naming a thing in a row: to a route of the app with `to`, elsewhere
 * with `href`. Among the words of a sentence `inText` keeps it underlined, so that more than its
 * colour tells it from them. */
export function TextLink({
  inText,
  className,
  ...rest
}: (LinkProps | (AnchorHTMLAttributes<HTMLAnchorElement> & { href: string })) & {
  inText?: boolean;
}) {
  const shown = {
    className: join('text-link', inText ? 'underline' : 'hover:underline', className),
  };
  return 'to' in rest ? <Link {...shown} {...rest} /> : <a {...shown} {...rest} />;
}

/** An action that reads as a link; `inText` keeps it as tall as the running text it stands in. */
export function LinkButton({
  inText,
  className,
  type = 'button',
  ...rest
}: ButtonProps & { inText?: boolean }) {
  return (
    <button
      type={type}
      className={join(
        'min-w-0 rounded text-left text-link enabled:hover:underline',
        !inText && TOUCH,
        className,
      )}
      {...rest}
    />
  );
}

/** A card pressed as a whole, among others of its kind; `aria-pressed` marks the chosen one. */
export function Tile({ className, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={join(
        'flex flex-col items-start gap-1 rounded border border-line p-3 text-left hover:bg-hover aria-pressed:border-accent aria-pressed:bg-selected',
        TOUCH,
        className,
      )}
      {...rest}
    />
  );
}

/** A whole row of a list that opens what it holds below it. */
export function RowButton({
  open,
  className,
  type = 'button',
  ...rest
}: ButtonProps & { open: boolean }) {
  return (
    <button
      type={type}
      aria-expanded={open}
      className={join(
        'flex w-full min-w-0 items-center gap-3 rounded px-3 py-2.5 text-left hover:bg-hover',
        TOUCH,
        className,
      )}
      {...rest}
    />
  );
}

/** What a row of a list holds, pressed as a whole: `opener` is a `ChoiceList` row's, so a press
 * while rows are chosen chooses instead, and `onOpen` runs only when it does not. Its frame and
 * hover are the row's own; `className` lays out what it holds. */
export function RowOpener({
  opener,
  onOpen,
  className,
  ...rest
}: Omit<ButtonProps, 'onClick'> & {
  opener?: { onClick: (event: MouseEvent<HTMLElement>) => void };
  onOpen?: () => void;
}) {
  return (
    <button
      type="button"
      {...rest}
      {...opener}
      onClick={(event) => {
        opener?.onClick(event);
        if (!event.defaultPrevented) onOpen?.();
      }}
      className={join('flex min-w-0 flex-1 items-center gap-2 text-left', className)}
    />
  );
}

/** The head of a table's column its rows are sorted by when pressed, with the way they run. */
export function SortHeader({
  label,
  sorted,
  onSort,
  ...rest
}: Omit<ThHTMLAttributes<HTMLTableCellElement>, 'onClick'> & {
  label: ReactNode;
  sorted?: 'ascending' | 'descending';
  onSort: () => void;
}) {
  const Way = sorted === 'descending' ? ChevronDown : ChevronUp;
  return (
    <th aria-sort={sorted} {...rest}>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onSort();
        }}
        className={join(TOUCH, 'inline-flex items-center gap-1 hover:text-ink')}
      >
        {label}
        {sorted && <Way size={14} aria-hidden />}
      </button>
    </th>
  );
}

/** One of a dialog's listed choices, `aria-pressed` when it is the chosen one. */
export function OptionButton({ className, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={join(
        'flex w-full min-w-0 items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-hover aria-pressed:bg-selected aria-pressed:font-semibold',
        TOUCH,
        className,
      )}
      {...rest}
    />
  );
}

/** A row of a page's side list that acts instead of leading elsewhere; its links take `sideRow`. */
export function SideButton({ className, type = 'button', ...rest }: ButtonProps) {
  return <button type={type} className={join(sideRow, className)} {...rest} />;
}

/** What an option of `Segmented` shows beside its name: an icon before it and a count after it. */
export interface Beside {
  icon?: LucideIcon;
  count?: string;
}

/** One of a few choices standing side by side, the chosen one pressed; an option's icon shows from
 * the width `sm` where `iconsFrom` says so. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  iconsFrom,
  iconsOnly = false,
  className,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string] | readonly [T, string, Beside])[];
  onChange: (value: T) => void;
  iconsFrom?: 'sm';
  /** Each option shows only its icon, its words in the tooltip and to a screen reader. */
  iconsOnly?: boolean;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={join('flex gap-1', className)}>
      {options.map(([option, text, beside]) => (
        <Segment
          key={option}
          text={text}
          beside={beside}
          pressed={value === option}
          iconsFrom={iconsFrom}
          iconsOnly={iconsOnly && Boolean(beside?.icon)}
          onClick={() => onChange(option)}
        />
      ))}
    </div>
  );
}

function Segment({
  text,
  beside,
  pressed,
  iconsFrom,
  iconsOnly,
  onClick,
}: {
  text: string;
  beside?: Beside;
  pressed: boolean;
  iconsFrom?: 'sm';
  iconsOnly: boolean;
  onClick: () => void;
}) {
  const { on, bubble } = useBubble(text);
  const Icon = beside?.icon;
  return (
    <>
      <button
        type="button"
        aria-pressed={pressed}
        aria-label={iconsOnly ? text : undefined}
        onClick={onClick}
        className={join(
          'inline-flex items-center gap-1.5 rounded px-2 py-1 text-sm text-muted hover:bg-hover aria-pressed:bg-selected aria-pressed:font-semibold aria-pressed:text-accent',
          TOUCH,
        )}
        {...(iconsOnly ? on : {})}
      >
        {Icon && (
          <Icon
            size={16}
            aria-hidden
            className={iconsFrom && !iconsOnly ? 'hidden sm:block' : undefined}
          />
        )}
        {!iconsOnly && text}
        {beside?.count !== undefined && (
          <span className="text-xs text-muted tabular-nums">{beside.count}</span>
        )}
      </button>
      {iconsOnly && bubble}
    </>
  );
}

// Positioned, so that what stands inside absolutely (an `sr-only` label in a table's head) is
// clipped with the rest instead of widening the whole page.
const SIDEWAYS = 'relative overflow-x-auto';

/** What may be wider than the screen, a table or a row of tiles, sliding sideways in itself. */
export function Wide({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={join(SIDEWAYS, className)} {...rest} />;
}

export interface Tab {
  id: string;
  label: string;
  content: () => ReactNode;
}

const TAB = join(
  'shrink-0 rounded px-2 py-1 text-sm text-muted hover:bg-hover aria-selected:bg-selected aria-selected:font-semibold aria-selected:text-accent aria-[current=page]:bg-selected aria-[current=page]:font-semibold aria-[current=page]:text-accent',
  TOUCH,
);
const TAB_LINE = `${SIDEWAYS} flex gap-1`;
const TAB_ROW = `${TAB_LINE} border-b border-line pb-2`;

/** The details of one thing, one kind at a time: the one `?tab=` names, else `initial`, else the
 * first. Choosing one replaces the address, so Back leaves the page instead of the tab. */
export function Tabs({ label, tabs, initial }: { label: string; tabs: Tab[]; initial?: string }) {
  const [params, setParams] = useSearchParams();
  const chosen = params.get('tab') ?? initial;
  const open = tabs.find((each) => each.id === chosen) ?? tabs[0];
  const choose = (id: string) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        next.set('tab', id);
        return next;
      },
      { replace: true },
    );
  return (
    <div className="flex flex-col gap-3">
      <div role="tablist" aria-label={label} className={TAB_ROW}>
        {tabs.map((each) => (
          <button
            key={each.id}
            type="button"
            role="tab"
            aria-selected={each === open}
            onClick={() => choose(each.id)}
            className={TAB}
          >
            {each.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={open.label} className="flex min-w-0 flex-col gap-4">
        {open.content()}
      </div>
    </div>
  );
}

/** Pages of one thing as tabs in one row, which slides sideways where it does not fit; `className`
 * places the row where it stands in a bar of its own. */
export function TabLinks({
  label,
  links,
  className,
}: {
  label: string;
  links: { to: string; label: string; end?: boolean }[];
  className?: string;
}) {
  return (
    <nav aria-label={label} className={className ? join(TAB_LINE, className) : TAB_ROW}>
      {links.map((each) => (
        <NavLink key={each.to} to={each.to} end={each.end} className={TAB}>
          {each.label}
        </NavLink>
      ))}
    </nav>
  );
}

/** `bare` is a field inside a frame of its own (chips, a prefix), which carries its height; `row`
 * a choice inside a list's line, as tall as the line's text; `bar` a choice on a tool bar, framed
 * only under the pointer. */
const DENSITIES = {
  normal: `${field} ${TOUCH}`,
  compact: `${compactField} ${TOUCH}`,
  small: `${smallField} ${TOUCH}`,
  bare: 'bg-transparent outline-none',
  row: 'rounded border border-line bg-surface px-1 py-1 text-sm',
  bar: 'rounded bg-transparent px-1.5 py-1 text-sm hover:bg-hover disabled:opacity-40',
};
type Density = keyof typeof DENSITIES;
const INVALID = 'aria-invalid:border-danger aria-invalid:text-danger';

export type FieldType =
  | 'text'
  | 'password'
  | 'email'
  | 'tel'
  | 'url'
  | 'number'
  | 'date'
  | 'month'
  | 'time'
  | 'datetime-local'
  | 'search'
  | 'file';

/** A field of text, a number, a date, a secret or files; a check or a choice is `Check` or `Radio`. */
export function Input({
  density = 'normal',
  className,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  type?: FieldType;
  density?: Density;
  ref?: Ref<HTMLInputElement>;
}) {
  return <input className={join(DENSITIES[density], INVALID, className)} {...rest} />;
}

export function TextArea({
  className,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  return <textarea className={join(field, TOUCH, INVALID, className)} {...rest} />;
}

export function Select({
  density = 'normal',
  className,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { density?: Density; ref?: Ref<HTMLSelectElement> }) {
  return <select className={join(DENSITIES[density], INVALID, className)} {...rest} />;
}

type Box = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'> & {
  /** Without it the box stands alone, named by `aria-label` or by a label around it. */
  label?: ReactNode;
  onChange: (checked: boolean, event: ChangeEvent<HTMLInputElement>) => void;
  ref?: Ref<HTMLInputElement>;
};

function Boxed({ type, label, onChange, className, ...rest }: Box & { type: string }) {
  if (label === undefined)
    return (
      <input
        type={type}
        className={className}
        onChange={(event) => onChange(event.target.checked, event)}
        {...rest}
      />
    );
  return (
    <label className={join('flex items-center gap-2 text-sm', className)}>
      <input
        type={type}
        className="shrink-0"
        onChange={(event) => onChange(event.target.checked, event)}
        {...rest}
      />
      <span className="min-w-0">{label}</span>
    </label>
  );
}

/** A check box with its label beside it. */
export function Check(props: Box) {
  return <Boxed type="checkbox" {...props} />;
}

/** One of a group's choices, with its label beside it. */
export function Radio(props: Box & { name: string }) {
  return <Boxed type="radio" {...props} />;
}

/** A value moved along a scale, named by `aria-label` or by a label around it. */
export function Slider({
  className,
  onChange,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'> & {
  onChange: (value: number) => void;
}) {
  return (
    <input
      type="range"
      className={className}
      onChange={(event) => onChange(event.target.valueAsNumber)}
      {...rest}
    />
  );
}

export function BackLink({ className, children, ...rest }: LinkProps) {
  return (
    <Link className={join('text-sm text-link hover:underline', className)} {...rest}>
      ← {children}
    </Link>
  );
}

/** A value to be copied whole, a key or a token, with the button that copies it. */
export function CopyField({ value }: { value: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-start gap-2">
      <code className="min-w-0 flex-1 rounded border border-line bg-panel px-2 py-1.5 font-mono text-xs break-all">
        {value}
      </code>
      <IconButton
        label={t(copied ? 'control.copied' : 'control.copy')}
        onClick={() => navigator.clipboard.writeText(value).then(() => setCopied(true))}
      >
        {copied ? <Checked size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
      </IconButton>
    </div>
  );
}

/** The kit's one tooltip: the props that show it on an element under the pointer or the focus,
 * and the bubble to render beside it. A press hides it, so it never covers the menu it opens. */
function useBubble(text: string) {
  const [shown, setShown] = useState<{ anchor: Element; box: DOMRect } | null>(null);
  const show = ({ currentTarget: anchor }: { currentTarget: Element }) => {
    setShown({ anchor, box: anchor.getBoundingClientRect() });
  };
  const hide = () => setShown(null);
  useEffect(() => {
    if (!shown) return;
    const moved = () => {
      const { top, left } = shown.anchor.getBoundingClientRect();
      if (top !== shown.box.top || left !== shown.box.left) hide();
    };
    window.addEventListener('scroll', moved, true);
    return () => window.removeEventListener('scroll', moved, true);
  }, [shown]);
  const box = shown?.box;
  const bubble =
    box &&
    createPortal(
      <span
        aria-hidden
        className="pointer-events-none fixed z-50 w-max max-w-72 -translate-x-1/2 rounded-md bg-ink px-2 py-1 text-xs wrap-anywhere text-surface shadow-lg"
        style={{
          ...(window.innerHeight - box.bottom < 64 && box.top > 64
            ? { bottom: window.innerHeight - box.top + 6 }
            : { top: box.bottom + 6 }),
          left: Math.min(Math.max(box.left + box.width / 2, 152), window.innerWidth - 152),
        }}
      >
        {text}
      </span>,
      document.body,
    );
  return {
    on: {
      onPointerEnter: show,
      onPointerLeave: hide,
      onPointerDown: hide,
      onFocus: show,
      onBlur: hide,
    },
    bubble,
  };
}

type Bubbled = Pick<
  HTMLAttributes<HTMLElement>,
  'onPointerEnter' | 'onPointerLeave' | 'onPointerDown' | 'onFocus' | 'onBlur'
>;

/** An element's own handlers run after the bubble's. */
function chained<T extends Bubbled>(on: ReturnType<typeof useBubble>['on'], own: T) {
  const call =
    <E,>(ours: (event: E) => void, theirs?: (event: E) => void) =>
    (event: E) => {
      ours(event as E);
      theirs?.(event);
    };
  return {
    onPointerEnter: call(on.onPointerEnter, own.onPointerEnter),
    onPointerLeave: call(on.onPointerLeave, own.onPointerLeave),
    onPointerDown: call(on.onPointerDown, own.onPointerDown),
    onFocus: call(on.onFocus, own.onFocus),
    onBlur: call(on.onBlur, own.onBlur),
  };
}

/** An icon whose words stand only in the kit's tooltip and for a screen reader. */
export function Tip({
  text,
  className,
  children,
}: {
  text: string;
  className?: string;
  children: ReactNode;
}) {
  const { on, bubble } = useBubble(text);
  return (
    <span
      role="img"
      aria-label={text}
      tabIndex={0}
      {...on}
      className={join('inline-flex shrink-0 items-center rounded', className)}
    >
      {children}
      {bubble}
    </span>
  );
}

/** How a thing stands, as one icon coloured by it: `ok` and `running` well, `busy` at work,
 * `stopped` and `off` on purpose, `unreachable` not heard from, `warning` and `critical` wrong. */
export type State =
  'ok' | 'running' | 'busy' | 'stopped' | 'off' | 'unreachable' | 'warning' | 'critical';

const STATES: Record<State, { icon: LucideIcon; tone: string }> = {
  ok: { icon: CircleCheck, tone: 'text-accent' },
  running: { icon: CirclePlay, tone: 'text-accent' },
  busy: { icon: LoaderCircle, tone: 'text-muted' },
  stopped: { icon: CircleStop, tone: 'text-stopped' },
  off: { icon: CircleMinus, tone: 'text-muted' },
  unreachable: { icon: Unplug, tone: 'text-danger' },
  warning: { icon: TriangleAlert, tone: 'text-warning' },
  critical: { icon: CircleAlert, tone: 'text-danger' },
};

/** A thing's state, a fault or a warning wherever it stands: its icon in the state's colour, and
 * its words only in the tooltip and for a screen reader. `icon` draws what it is about instead,
 * still coloured by the state; `muted` greys a state that has passed. */
export function Status({
  state,
  label,
  icon,
  muted,
  size = 16,
}: {
  state: State;
  label: string;
  icon?: LucideIcon;
  muted?: boolean;
  size?: 14 | 16 | 18;
}) {
  const shown = STATES[state];
  const Icon = icon ?? shown.icon;
  return (
    <Tip text={label} className={muted ? 'text-muted' : shown.tone}>
      <Icon size={size} aria-hidden className={state === 'busy' ? 'animate-spin' : undefined} />
    </Tip>
  );
}

/** The way to where one stands, its steps one after another, the last the page itself; `compact`
 * keeps only that last step below `sm`, for a trail in a page's head. */
export function Crumbs({
  label,
  compact,
  className,
  children,
}: {
  label: string;
  compact?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const steps = Children.toArray(children);
  return (
    <nav
      aria-label={label}
      className={join(
        'flex min-w-0 items-center gap-1 text-sm',
        compact ? '-m-1 overflow-hidden p-1 whitespace-nowrap' : 'flex-wrap',
        className,
      )}
    >
      {steps.map((step, index) => (
        <span key={index} className="contents">
          {index > 0 && (
            <ChevronRight
              size={14}
              aria-hidden
              className={join('shrink-0 text-muted', compact && 'max-sm:hidden')}
            />
          )}
          {step}
        </span>
      ))}
    </nav>
  );
}

const CRUMB = `${TOUCH} flex min-w-0 max-w-48 shrink-0 items-center gap-1 rounded px-1 text-muted hover:bg-hover hover:text-ink aria-[current]:max-w-none aria-[current]:shrink aria-[current]:font-medium aria-[current]:text-ink`;

/** A step of `Crumbs`: a link with `to`, else a button, either taking the rest (a title, a drop
 * target's handlers); `current` is the page itself, `opens` the
 * step that opens its own menu, `folds` one a compact trail hides below `sm`. */
export function Crumb({
  current,
  opens,
  folds,
  to,
  className,
  children,
  type = 'button',
  disabled,
  ref,
  ...rest
}: HTMLAttributes<HTMLElement> & {
  current?: boolean;
  opens?: boolean;
  folds?: boolean;
  to?: string;
  type?: 'button' | 'submit';
  disabled?: boolean;
  ref?: Ref<HTMLButtonElement>;
}) {
  const shown = {
    ...rest,
    'aria-current': current ? ('page' as const) : undefined,
    className: join(CRUMB, folds && 'max-sm:hidden', className),
  };
  const content = (
    <>
      <span className="truncate">{children}</span>
      {opens && <ChevronDown size={14} aria-hidden className="shrink-0 text-muted" />}
    </>
  );
  return to !== undefined ? (
    <Link to={to} {...shown}>
      {content}
    </Link>
  ) : (
    <button ref={ref} type={type} disabled={disabled} {...shown}>
      {content}
    </button>
  );
}

/** One of several open things in a row of tabs, closed by its own cross. */
export function ClosableTab({
  current,
  closeLabel,
  onOpen,
  onClose,
  children,
}: {
  current: boolean;
  closeLabel: string;
  onOpen: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className={join(
        'flex max-w-56 min-w-0 shrink-0 items-center rounded-lg text-sm',
        current && 'bg-selected',
      )}
    >
      <button
        type="button"
        aria-current={current || undefined}
        onClick={onOpen}
        className={`${TOUCH} min-w-0 truncate px-2 py-1`}
      >
        {children}
      </button>
      <IconButton label={closeLabel} onClick={onClose}>
        <X size={14} aria-hidden />
      </IconButton>
    </div>
  );
}

/** A filter standing in a list of them, `name: value` with its cross; `wrong` when it cannot be
 * read, `fixed` one that may not be removed now, and `onName` turns its name into a switch to the filter's other kind, `turn` its words. */
export function FilterChip({
  name,
  onName,
  turn,
  wrong,
  removeLabel,
  onRemove,
  fixed,
  children,
}: {
  name?: string;
  onName?: () => void;
  turn?: string;
  wrong?: boolean;
  removeLabel: string;
  onRemove: () => void;
  fixed?: boolean;
  children: ReactNode;
}) {
  return (
    <li
      className={join(
        'inline-flex min-w-0 items-center gap-1 rounded border py-0.5 pr-0.5 pl-2 text-sm',
        wrong ? 'border-danger text-danger' : 'border-line',
      )}
    >
      {name &&
        (onName ? (
          <Turn label={turn ?? name} named={turn ? `${name}: ${turn}` : name} onClick={onName}>
            {name}:
          </Turn>
        ) : (
          <span className="text-muted">{name}:</span>
        ))}
      <span className="truncate">{children}</span>
      <IconButton label={removeLabel} disabled={fixed} onClick={onRemove}>
        <X size={14} aria-hidden />
      </IconButton>
    </li>
  );
}

function Turn({ label, named, ...rest }: ButtonProps & { label: string; named: string }) {
  const { on, bubble } = useBubble(label);
  return (
    <>
      <button
        type="button"
        aria-label={named}
        className="rounded text-muted underline decoration-dotted underline-offset-2 hover:text-ink"
        {...rest}
        {...chained(on, rest)}
      />
      {bubble}
    </>
  );
}

/** A choice of one colour among round samples; each colour is the thing's own, a value of its data. */
export function Swatches<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string; color: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          aria-label={option.label}
          onClick={() => onChange(option.value)}
          className="size-7 rounded-full border-2 border-transparent aria-checked:border-ink"
          style={{ backgroundColor: option.color }}
        />
      ))}
    </div>
  );
}

/** A small round switch with a count, `aria-pressed` when it is one's own (a reaction); `tip`
 * names who stands behind the count. Its content is shown and hidden from a screen reader by the
 * caller, which names it in `aria-label`. */
export function CountChip({
  count,
  tip,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps & { count: string; tip?: string }) {
  const { on, bubble } = useBubble(tip ?? '');
  return (
    <>
      <button
        type={type}
        className={join(
          'flex items-center gap-1 rounded-full border border-line bg-raised px-2 py-0.5 text-sm leading-5 hover:bg-hover aria-pressed:border-accent aria-pressed:bg-selected disabled:cursor-default',
          className,
        )}
        {...rest}
        {...(tip ? chained(on, rest) : {})}
      >
        {children}
        <span aria-hidden className="text-xs text-muted tabular-nums">
          {count}
        </span>
      </button>
      {tip && bubble}
    </>
  );
}

/** A small picture chosen among others (a page of a scan), `current` the one shown; `badge` its
 * number in the corner. Its size comes from `className`. */
export function ThumbButton({
  current,
  badge,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps & { current: boolean; badge?: ReactNode }) {
  return (
    <button
      type={type}
      aria-current={current}
      className={join(
        'relative block overflow-hidden rounded border-2 border-line aria-[current=true]:border-accent',
        className,
      )}
      {...rest}
    >
      {children}
      {badge !== undefined && (
        <span className="absolute right-0 bottom-0 rounded-tl bg-raised px-1 text-xs tabular-nums">
          {badge}
        </span>
      )}
    </button>
  );
}

const QUOTE = 'line-clamp-3 border-l-2 border-comment-active pl-2 text-left text-sm text-muted';

/** A quoted excerpt of the text a thread or reply is about, up to three lines; with `onClick` it
 * opens that place. */
export function Quote({ className, type = 'button', onClick, children, ...rest }: ButtonProps) {
  return onClick ? (
    <button
      type={type}
      onClick={onClick}
      className={join(QUOTE, 'hover:text-ink', className)}
      {...rest}
    >
      {children}
    </button>
  ) : (
    <p className={join(QUOTE, className)}>{children}</p>
  );
}
