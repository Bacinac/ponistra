import { LoaderCircle } from 'lucide-react';
import {
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type ChangeEvent,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { Link, NavLink, useSearchParams, type LinkProps } from 'react-router';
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

const ICON = 'ponistra-command p-1.5 text-muted hover:bg-hover hover:text-ink disabled:opacity-40';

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

/** A button of an action. `busy` replaces its label with the progress while the action runs. */
export function Button({
  tone = 'plain',
  busy,
  type = 'button',
  className,
  children,
  ...rest
}: ButtonProps & { tone?: keyof typeof TONES; busy?: string | false }) {
  return (
    <button type={type} className={join(TONES[tone], className)} {...rest}>
      {busy && <LoaderCircle size={16} aria-hidden className="animate-spin" />}
      {busy || children}
    </button>
  );
}

/** A button that shows only its icon; `label` is what it is called for a screen reader and on
 * hover. `narrow` is for a row of many, where a pointer's button is 28 px wide. */
export function IconButton({
  label,
  narrow,
  className,
  type = 'button',
  ...rest
}: ButtonProps & { label: string; narrow?: boolean }) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={join(ICON, narrow ? TOUCH_NARROW : TOUCH_SQUARE, className)}
      {...rest}
    />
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
  const shown = {
    'aria-label': label,
    title: label,
    className: join('inline-flex items-center justify-center', ICON, TOUCH_SQUARE, className),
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

/** A card pressed as a whole, among others of its kind. */
export function Tile({ className, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={join(
        'flex flex-col items-start gap-1 rounded border border-line p-3 text-left hover:bg-hover',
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

/** One of a few choices standing side by side, the chosen one pressed. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={join('flex gap-1', className)}>
      {options.map(([option, text]) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={join(
            'rounded px-2 py-1 text-sm text-muted hover:bg-hover aria-pressed:bg-selected aria-pressed:font-semibold aria-pressed:text-accent',
            TOUCH,
          )}
        >
          {text}
        </button>
      ))}
    </div>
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
 * a choice inside a list's line, as tall as the line's text. */
const DENSITIES = {
  normal: `${field} ${TOUCH}`,
  compact: `${compactField} ${TOUCH}`,
  small: `${smallField} ${TOUCH}`,
  bare: 'bg-transparent outline-none',
  row: 'rounded border border-line bg-surface px-1 py-1 text-sm',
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
