/** The least height of a control: 32 px, and 40 px where a finger presses it (below `sm`). */
export const TOUCH = 'min-h-10 sm:min-h-8';
export const TOUCH_SQUARE = `${TOUCH} min-w-10 sm:min-w-8`;
export const field =
  'rounded-lg border border-control bg-raised px-3 py-2 text-ink disabled:opacity-60';
export const compactField =
  'rounded-lg border border-control bg-raised px-3 py-1.5 text-sm text-ink disabled:opacity-60';
export const smallField =
  'rounded-lg border border-control bg-raised px-2 py-0.5 text-sm text-ink disabled:opacity-60';
export const button =
  'ponistra-command inline-flex items-center gap-2 border border-control px-3 py-1.5 text-sm hover:bg-hover disabled:opacity-60';
/** The one action of a line in a list, beside its ⋯: small and without a frame. */
export const softButton =
  'ponistra-command inline-flex items-center gap-1.5 px-2 py-1 text-sm text-accent hover:bg-hover disabled:opacity-40';
export const primaryButton =
  'ponistra-command inline-flex items-center gap-2 bg-accent px-3 py-1.5 text-sm font-medium text-on-accent hover:bg-accent-hover disabled:opacity-60';
export const dangerButton =
  'ponistra-command inline-flex items-center gap-2 bg-danger px-3 py-1.5 text-sm font-medium text-on-danger disabled:opacity-60';
export const sideRow = `${TOUCH} flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-hover aria-[current=page]:bg-selected aria-[current=page]:text-accent aria-[current=page]:font-semibold`;
export const overlay = 'fixed inset-0 z-50 bg-scrim';
export const menu =
  'z-50 max-h-[var(--radix-dropdown-menu-content-available-height,var(--radix-context-menu-content-available-height))] min-w-44 overflow-y-auto rounded-xl border border-line bg-raised p-1 text-ink shadow-lg';
export const menuItem =
  'flex cursor-default items-center gap-2 rounded-lg px-3 py-1.5 text-sm outline-none data-highlighted:bg-hover data-disabled:opacity-40';
