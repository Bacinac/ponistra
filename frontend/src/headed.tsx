import type { LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { TOUCH } from './styles';

/** A part of a settings page: its heading with what it does at the right, what it holds below. */
export function Headed({
  heading,
  icon: Icon,
  action,
  singleLine,
  children,
}: {
  heading: string;
  icon?: LucideIcon;
  action?: ReactNode;
  singleLine?: boolean;
  children?: ReactNode;
}) {
  return (
    <section
      aria-label={heading}
      className={`flex flex-col gap-3 ${Icon ? 'ponistra-card p-5' : ''}`}
    >
      <div
        className={`flex min-h-9 items-center justify-between gap-2 ${singleLine ? '' : 'flex-wrap'}`}
      >
        <h2 className="ponistra-section flex min-w-0 items-center gap-3 text-base">
          {Icon && (
            <span className="ponistra-symbol">
              <Icon size={20} aria-hidden />
            </span>
          )}
          {singleLine ? (
            <span className="truncate" title={heading}>
              {heading}
            </span>
          ) : (
            heading
          )}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** The small heading of a group inside a card, above its own lines. */
export function SectionLabel({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h3 id={id} className="text-xs font-semibold tracking-wide text-muted uppercase">
      {children}
    </h3>
  );
}

/** A field and its buttons in one row, wrapping under the field where the row is narrow. */
export const inline = 'flex flex-wrap items-end gap-2';
export const inlineField = 'flex min-w-48 flex-1 flex-col gap-1 text-sm';

/** The name of a line that opens what is below it, with no sign beside it; `wraps` lets it run
 * over lines instead of cutting it. The rest goes to its button, so a list row's press-for-menu
 * reaches it too. */
export function Unfold({
  open,
  onToggle,
  wraps,
  className = 'font-semibold',
  children,
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & {
  open: boolean;
  onToggle: () => void;
  wraps?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      {...rest}
      onClick={onToggle}
      className={`min-w-0 rounded text-left enabled:hover:underline ${wraps ? '' : `truncate ${TOUCH}`} ${className}`}
    >
      {children}
    </button>
  );
}

/** A list that stays closed under its heading until it is asked for. */
export function Folded({
  heading,
  note,
  children,
}: {
  heading: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <details className="flex flex-col rounded-lg border border-line">
      <summary className="flex items-center gap-2 px-4 py-2 hover:bg-hover hover:no-underline">
        <span className="font-semibold">{heading}</span>
        {note && <span className="text-sm text-muted tabular-nums">{note}</span>}
      </summary>
      <div className="px-4 pt-1 pb-3">{children}</div>
    </details>
  );
}
