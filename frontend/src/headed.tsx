import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { TOUCH } from './controls';

/** A part of a settings page: its heading with what it does at the right, what it holds below. */
export function Headed({
  heading,
  icon: Icon,
  action,
  children,
}: {
  heading: string;
  icon?: LucideIcon;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section
      aria-label={heading}
      className={`flex flex-col gap-3 ${Icon ? 'ponistra-card p-5' : ''}`}
    >
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
        <h2 className="ponistra-section flex min-w-0 items-center gap-3 text-base">
          {Icon && (
            <span className="ponistra-symbol">
              <Icon size={19} aria-hidden />
            </span>
          )}
          {heading}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A field and its buttons in one row, wrapping under the field where the row is narrow. */
export const inline = 'flex flex-wrap items-end gap-2';
export const inlineField = 'flex min-w-48 flex-1 flex-col gap-1 text-sm';

/** The name of a line that opens what is below it, with no sign beside it. */
export function Unfold({
  open,
  onToggle,
  disabled,
  className = 'font-semibold',
  children,
}: {
  open: boolean;
  onToggle: () => void;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      disabled={disabled}
      onClick={onToggle}
      className={`min-w-0 truncate rounded text-left enabled:hover:underline ${TOUCH} ${className}`}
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
