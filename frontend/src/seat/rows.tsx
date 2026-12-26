import type { LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { RowButton, Status } from '../controls';
import type { Said } from '../machines/Line';
import { useI18n } from '../i18n';
import { Problem } from '../machines/parts';
import { failure } from './failure';

/** One entry of a list on the seat screen: what it is at a glance, what can be done with it
 * once opened. */
export function Row({
  icon: Icon,
  name,
  state,
  marks,
  open,
  onToggle,
  children,
}: {
  icon: LucideIcon;
  name: string;
  /** A value as text, a state as its icon. */
  state?: string | Said;
  marks?: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <li className="overflow-hidden rounded-xl border border-line bg-raised">
      <RowButton open={open} aria-controls={id} onClick={onToggle}>
        <span className="ponistra-symbol">
          <Icon size={18} aria-hidden />
        </span>
        <span className="min-w-0 flex-1 truncate">{name}</span>
        {marks}
        {typeof state === 'string' ? (
          <span className="shrink-0 text-sm text-muted">{state}</span>
        ) : (
          state && <Status {...state} />
        )}
      </RowButton>
      {open && (
        <div id={id} className="flex flex-col gap-3 border-t border-line px-3 py-3">
          {children}
        </div>
      )}
    </li>
  );
}

/** One page of the machine's settings, under its own address. */
export function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children}
    </div>
  );
}

/** What a setting's request answered in place of its data. */
export function Unread({ error }: { error: Error | null }) {
  const { t } = useI18n();
  if (!error) return <p className="text-sm text-muted">{t('seat.loading')}</p>;
  return <Problem message={failure(error, t, { 409: 'seat.error.noSession' })} />;
}
