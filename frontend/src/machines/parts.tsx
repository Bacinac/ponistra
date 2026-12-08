import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { formatSize, formatSpace } from '../explorer';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import type { HealthState } from './api';

const SIZE_UNITS: Record<string, number> = {
  '': 1,
  B: 1,
  kB: 1e3,
  KB: 1e3,
  MB: 1e6,
  GB: 1e9,
  TB: 1e12,
  KiB: 2 ** 10,
  MiB: 2 ** 20,
  GiB: 2 ** 30,
  TiB: 2 ** 40,
};

/** The bytes of a size as Incus keeps a limit, `512MiB` or `2GB`; none for one in no known form. */
export function bytesOf(value: string): number | undefined {
  const [, amount, unit] = /^(\d+(?:\.\d+)?)\s*([kKMGT]i?B|B)?$/.exec(value.trim()) ?? [];
  const factor = amount && SIZE_UNITS[unit ?? ''];
  return factor ? Number(amount) * factor : undefined;
}

/** The lowest top of a chart's axis in a fixed unit, whose marks would otherwise all read zero. */
export const LEAST = { space: 1e8, rate: 1e5 };

export function useFormats() {
  const { formatNumber, formatAmount, formatDate, language } = useI18n();
  const space = (value: number) => formatSpace(value, formatAmount);
  return {
    space,
    file: (value: number) => formatSize(value, formatAmount),
    /** A limit of Incus' in the page's own units. */
    size: (value: string) => {
      const bytes = bytesOf(value);
      return bytes === undefined ? value : space(bytes);
    },
    /** A size in whole gigabytes, so that sizes in a column compare by their digits alone. */
    gigabytes: (value: number) =>
      value > 0 && value < 1e9 ? '< 1 GB' : `${formatNumber(Math.round(value / 1e9))} GB`,
    rate: (value: number) => `${formatAmount(value / 1e6)} MB/s`,
    percent: (value: number) => `${formatNumber(Math.round(value * 10) / 10)} %`,
    number: (value: number) => formatNumber(Math.round(value * 100) / 100),
    celsius: (value: number) => `${formatNumber(Math.round(value))} °C`,
    date: (iso: string | null | undefined) => (iso ? formatDate(iso) : '—'),
    /** How long ago, in the largest whole unit: "5 minutes ago". */
    age: (iso: string | null | undefined) => {
      if (!iso) return '—';
      const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
      const ago = new Intl.RelativeTimeFormat(language, { numeric: 'always' });
      if (minutes < 60) return ago.format(-minutes, 'minute');
      if (minutes < 1440) return ago.format(-Math.round(minutes / 60), 'hour');
      return ago.format(-Math.round(minutes / 1440), 'day');
    },
  };
}

/** What a request to the machine answered instead of its data, said where the data would be. */
export function Failure({ error }: { error: Error | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-sm text-danger">
      {error.message}
    </p>
  );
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

const HEALTH_TONES: Record<HealthState, Tone> = {
  green: 'ok',
  red: 'bad',
  checking: 'quiet',
  waiting: 'quiet',
};

export function HealthPill({ state }: { state: HealthState }) {
  const { t } = useI18n();
  return <Pill tone={HEALTH_TONES[state]}>{t(`machine.health.${state}`)}</Pill>;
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
}: {
  share: number;
  label: string;
  kind?: 'use' | 'charge' | 'progress';
  alarmed?: boolean;
  /** What stands for the share in its own unit. */
  said?: string;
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
        className="h-2 min-w-24 flex-1 overflow-hidden rounded-full bg-panel"
      >
        <div
          className={`h-full rounded-full ${alarmed ? 'bg-danger' : 'bg-accent'}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      <span className="w-14 shrink-0 text-right text-xs text-muted tabular-nums">
        {said ?? percent(clamped)}
      </span>
    </div>
  );
}

export const amount = 'text-right whitespace-nowrap tabular-nums';

/** The header cells over `Space`. */
export function SpaceHead() {
  const { t } = useI18n();
  return (
    <>
      <th className="text-right!">{t('machine.used')}</th>
      <th className="w-1/3" />
      <th className="text-right!">{t('machine.free')}</th>
    </>
  );
}

/** The cells of what is taken, how full that makes its space, and what is left. */
export function Space({ label, used, free }: { label: string; used: number; free: number }) {
  const format = useFormats();
  return (
    <>
      <td className={amount}>{format.gigabytes(used)}</td>
      <td>
        <Meter share={used > 0 ? (used / (used + free)) * 100 : 0} label={label} />
      </td>
      <td className={amount}>{format.gigabytes(free)}</td>
    </>
  );
}

export const card = 'flex flex-col gap-3 rounded-lg border border-line bg-raised p-4';

export const table =
  'w-full border-collapse text-sm [&_td]:py-1.5 [&_td]:pr-4 [&_th]:pb-1.5 [&_th]:pr-4 [&_th]:text-left [&_th]:font-medium [&_th]:text-muted [&_tbody_tr]:border-t [&_tbody_tr]:border-line';
