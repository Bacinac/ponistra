import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Status } from '../controls';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { useFormats } from './words';

/** What a request to the machine answered instead of its data, said where the data would be. */
export function Failure({ error }: { error: Error | null }) {
  return <Problem message={error?.message ?? null} />;
}

export function Problem({ message }: { message: string | null }) {
  // A span, since a confirmation's text, where it also stands, is a paragraph itself.
  return message ? (
    <span role="alert" className="block text-sm text-danger">
      {message}
    </span>
  ) : null;
}

export function Loaded<T>({
  query,
  children,
}: {
  query: UseQueryResult<T, Error>;
  children: (data: T) => ReactNode;
}) {
  const { t } = useI18n();
  if (query.data !== undefined) return children(query.data);
  if (query.error) return <Failure error={query.error} />;
  return <Status state="busy" label={t('machine.loading')} />;
}

export function Facts({ children }: { children: ReactNode }) {
  return (
    <dl className="grid grid-cols-[minmax(8rem,max-content)_1fr] gap-x-6 gap-y-1.5 text-sm">
      {children}
    </dl>
  );
}

export function Fact({ label, children }: { label: MessageKey; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <>
      <dt className="text-muted">{t(label)}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

/** A share filled, as a bar with its percent beside it. */
const ALARMED = {
  use: (share: number) => share >= 90,
  charge: (share: number) => share <= 10,
  progress: () => false,
};

/** `use` is red when nearly full, `charge` when nearly empty, `progress` never; `mark` is a share
 * of the scale it marks, named by `markLabel`. */
export function Meter({
  share,
  label,
  kind = 'use',
  alarmed = ALARMED[kind](share),
  said,
  narrow,
  mark,
  markLabel,
}: {
  share: number;
  label: string;
  kind?: 'use' | 'charge' | 'progress';
  alarmed?: boolean;
  /** What stands for the share in its own unit; null where the bar alone says it. */
  said?: string | null;
  /** Fits a measure's tile instead of keeping a table's column from squeezing it away. */
  narrow?: boolean;
  mark?: number;
  markLabel?: string;
}) {
  const { percent } = useFormats();
  const clamped = Math.max(0, Math.min(100, share));
  return (
    <div className="flex items-center gap-2">
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(clamped)}
        className={`relative h-2 ${narrow ? 'min-w-0' : 'min-w-24'} flex-1 overflow-hidden rounded-full bg-panel`}
      >
        <div
          className={`h-full rounded-full ${alarmed ? 'bg-danger' : 'bg-accent'}`}
          style={{ width: `${clamped}%` }}
        />
        {mark !== undefined && (
          <div
            title={markLabel}
            className="absolute inset-y-0 w-0.5 bg-ink"
            style={{ left: `${Math.max(0, Math.min(99.5, mark))}%` }}
          />
        )}
      </div>
      {said !== null && (
        <span className="w-14 shrink-0 text-right text-xs text-muted tabular-nums">
          {said ?? percent(clamped)}
        </span>
      )}
    </div>
  );
}

export const amount = 'text-right whitespace-nowrap tabular-nums';

/** The header cells over `Space`. */
export function SpaceHead() {
  const { t } = useI18n();
  return (
    <>
      <th className="text-right!">{t('machine.used')} GB</th>
      <th className="w-1/3" />
      <th className="text-right!">{t('machine.free')} GB</th>
    </>
  );
}

/** The cells of what is taken, how full that makes its space, and what is left. */
export function Space({ label, used, free }: { label: string; used: number; free: number }) {
  const format = useFormats();
  return (
    <>
      <td className={amount}>{format.gb(used)}</td>
      <td>
        <Meter share={used > 0 ? (used / (used + free)) * 100 : 0} label={label} said={null} />
      </td>
      <td className={amount}>{format.gb(free)}</td>
    </>
  );
}

export const card = 'ponistra-card flex min-w-0 flex-col gap-4 p-4';

export const table =
  'w-full border-collapse text-sm [&_td]:py-1.5 [&_td]:pr-4 [&_th]:pb-1.5 [&_th]:pr-4 [&_th]:text-left [&_th]:font-medium [&_th]:text-muted [&_tbody_tr]:border-t [&_tbody_tr]:border-line';
