import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { formatSize, formatSpace } from '../explorer';
import { isMessageKey, useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import type { Guest } from './api';

/** The lowest top of a chart's axis in a fixed unit, whose marks would otherwise all read zero. */
export const LEAST = { space: 1e8, rate: 1e5 };

export function useFormats() {
  const { formatNumber, formatAmount, formatDate, language } = useI18n();
  const space = (value: number) => formatSpace(value, formatAmount);
  const takenOf = (used: number, total: number) => {
    const places = total >= 1e11 ? 0 : total >= 1e10 ? 1 : 2;
    const gb = (value: number) =>
      formatNumber(Math.round((value / 1e9) * 10 ** places) / 10 ** places);
    return `${gb(used)} / ${gb(total)}`;
  };
  const mbps = (value: number) => formatAmount(value / 1e6);
  const share = (value: number) => formatNumber(Math.round(value * 10) / 10);
  return {
    space,
    file: (value: number) => formatSize(value, formatAmount),
    /** A size in GB without its unit, for a column that names the unit in its head. */
    gb: (value: number) => formatSpace(value, formatAmount).replace(/ GB$/, ''),
    /** What is taken of a whole, both in GB, with as many decimals as the whole's size needs:
     * none from 100 GB, so a line of a large pool fits its column. */
    taken: (used: number, total: number) => `${takenOf(used, total)} GB`,
    /** As `taken`, for a column that names GB in its head. */
    takenOf,
    rate: (value: number) => `${mbps(value)} MB/s`,
    /** A rate in MB/s without its unit, for a column that names it in its head. */
    mbps,
    percent: (value: number) => `${share(value)} %`,
    /** A percentage without its sign, for a column that names it in its head. */
    share,
    number: (value: number) => formatNumber(Math.round(value * 100) / 100),
    celsius: (value: number) => `${formatNumber(Math.round(value))} °C`,
    date: (iso: string | null | undefined) => (iso ? formatDate(iso) : '—'),
    /** How long ago, in the largest whole unit: "now", "5 minutes ago", "yesterday". */
    age: (iso: string | null | undefined) => {
      if (!iso) return '—';
      const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
      const ago = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
      // Zero minutes would read "this minute"; zero seconds reads "now".
      if (minutes === 0) return ago.format(0, 'second');
      if (minutes < 60) return ago.format(-minutes, 'minute');
      if (minutes < 1440) return ago.format(-Math.round(minutes / 60), 'hour');
      return ago.format(-Math.round(minutes / 1440), 'day');
    },
  };
}

/** A guest's state and kind as its machine says them, in the page's language; a state Ponistra
 * does not know yet stands as the machine said it. */
export function useGuestWords() {
  const { t } = useI18n();
  return {
    status: (status: string) => {
      const key = `machine.guest.status.${status}`;
      return isMessageKey(key) ? t(key) : status;
    },
    kind: (kind: Guest['kind']) => t(`machine.guest.kind.${kind}`),
  };
}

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
  return <p className="text-sm text-muted">{t('machine.loading')}</p>;
}

export type Tone = 'ok' | 'bad' | 'stopped' | 'quiet';

const TONES: Record<Tone, string> = {
  ok: 'border-accent text-accent',
  bad: 'border-danger text-danger',
  stopped: 'border-stopped text-stopped',
  quiet: 'border-line text-muted',
};

export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}
    >
      {children}
    </span>
  );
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

/** `use` is red when nearly full, `charge` when nearly empty, `progress` never. */
export function Meter({
  share,
  label,
  kind = 'use',
  alarmed = ALARMED[kind](share),
  said,
  narrow,
}: {
  share: number;
  label: string;
  kind?: 'use' | 'charge' | 'progress';
  alarmed?: boolean;
  /** What stands for the share in its own unit; null where the bar alone says it. */
  said?: string | null;
  /** Fits a measure's tile instead of keeping a table's column from squeezing it away. */
  narrow?: boolean;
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
        className={`h-2 ${narrow ? 'min-w-0' : 'min-w-24'} flex-1 overflow-hidden rounded-full bg-panel`}
      >
        <div
          className={`h-full rounded-full ${alarmed ? 'bg-danger' : 'bg-accent'}`}
          style={{ width: `${clamped}%` }}
        />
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

export const card = 'flex flex-col gap-3 rounded-lg border border-line bg-raised p-4';

export const table =
  'w-full border-collapse text-sm [&_td]:py-1.5 [&_td]:pr-4 [&_th]:pb-1.5 [&_th]:pr-4 [&_th]:text-left [&_th]:font-medium [&_th]:text-muted [&_tbody_tr]:border-t [&_tbody_tr]:border-line';
