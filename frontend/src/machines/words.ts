import { formatSize, formatSpace } from '../explorer';
import { isMessageKey, useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { KEEPS, olderKeep, useGuests } from './api';
import type { Guest, GuestResources, Keep } from './contract';
import { shown } from './names';

export function useChartFormats() {
  const { formatAmount, formatNumber } = useI18n();
  const number = (value: number) =>
    value > 0 && value < 0.1 ? '<' + formatNumber(0.1) : formatNumber(Math.round(value * 10) / 10);
  const gb = (bytes: number) =>
    bytes > 0 && bytes < 1e7 ? '<' + formatAmount(0.01) : formatAmount(bytes / 1e9);
  return {
    gb,
    number,
    percent: (value: number) => number(value) + ' %',
    space: (bytes: number) => gb(bytes) + ' GB',
    rate: (bytes: number) => number(bytes / 1e6) + ' MB/s',
  };
}

export function useFormats() {
  const { formatNumber, formatAmount, formatTenths, formatDate, language } = useI18n();
  const space = (value: number) => formatSpace(value, formatAmount);
  const takenOf = (used: number, total: number) =>
    `${formatTenths(used / 1e9)} / ${formatTenths(total / 1e9)}`;
  const mbps = (value: number) => formatAmount(value / 1e6);
  const share = (value: number) => formatTenths(value);
  return {
    space,
    file: (value: number) => formatSize(value, formatAmount),
    /** A size in GB without its unit, for a column that names the unit in its head. */
    gb: (value: number) => formatSpace(value, formatAmount).replace(/ GB$/, ''),
    /** What is taken of a whole, both in GB to one decimal. */
    taken: (used: number, total: number) => `${takenOf(used, total)} GB`,
    /** As `taken`, for a column that names GB in its head. */
    takenOf,
    rate: (value: number) => `${mbps(value)} MB/s`,
    /** A rate in MB/s without its unit, for a column that names it in its head. */
    mbps,
    percent: (value: number) => `${share(value)} %`,
    /** A percentage a device counts in whole steps, as SMART and ZFS give theirs. */
    wholePercent: (value: number) => `${formatNumber(Math.round(value))} %`,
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

/** What a guest goes by, from its own name: the name people gave it where this machine has the
 * guest, else its own with a capital. */
export function useGuestShown() {
  const guests = useGuests().data;
  return (name: string) => shown(guests?.find((each) => each.name === name) ?? { name });
}

/** A guest's processors as given, `4 cores` or, pinned, `4 cores (0-3)`, and its guarantee and
 * cap where it has them. */
export function useProcessors() {
  const { t, tCount } = useI18n();
  const format = useFormats();
  return (cpu: GuestResources['cpu'], full = false) =>
    [
      `${tCount('machine.cores', cpu.cores)}${cpu.set ? ` (${cpu.set})` : ''}`,
      full && `${t('machine.guest.guarantee')} ${format.number(cpu.guarantee)}`,
      full && cpu.cap && `${t('machine.guest.cap')} ${format.number(cpu.cap)}`,
    ]
      .filter(Boolean)
      .join(' · ');
}

/** A pool's or a device's ZFS state in the page's language; a state Ponistra does not know yet
 * stands as ZFS said it. */
export const stateWord = (state: string, t: (key: MessageKey) => string) => {
  const key = `machine.pool.state.${state}`;
  return isMessageKey(key) ? t(key) : state;
};

/** Go's zero time, which the agent sends for a moment that has not come yet. */
export const when = (iso: string | undefined) =>
  iso && !iso.startsWith('0001-') ? iso : undefined;

/** A snapshot policy in words, `24 hourly · 14 daily`, one that takes none `never`, and none in
 * force empty; an agent before retention.Keep gives it as `hourly=24 daily=14`. */
export function useKeeps() {
  const { t } = useI18n();
  const format = useFormats();
  const words = (kind: (typeof KEEPS)[number], count: number) =>
    `${format.number(count)} ${t(`machine.backup.keep.${kind}`)}`;
  return (keep: Keep | string | null): string => {
    if (keep === null) return '';
    if (olderKeep(keep))
      return keep
        .split(/\s+/)
        .filter(Boolean)
        .map((part) => {
          const [kind, count] = part.split('=');
          return (KEEPS as readonly string[]).includes(kind) && /^\d+$/.test(count ?? '')
            ? words(kind as (typeof KEEPS)[number], Number(count))
            : part;
        })
        .join(' · ');
    const taken = KEEPS.filter((each) => keep[each] > 0);
    return taken.length > 0
      ? taken.map((each) => words(each, keep[each])).join(' · ')
      : t('machine.backup.never');
  };
}

const EVERY = /^(\d+)([hd])$/;

/** How often a guest or a dataset is copied, as its machine writes it: `never`, hours as `6h`,
 * days as `3d`, and empty or `1d` for the rule's nightly copy. */
export function useEvery() {
  const { t, tCount, formatNumber } = useI18n();
  return (value: string) => {
    if (value === 'never') return t('machine.backup.never');
    if (value === '' || value === '1d') return t('machine.backup.nightly');
    const [, count, unit] = EVERY.exec(value) ?? [];
    if (!count) return value;
    return unit === 'h'
      ? t('machine.backup.hours').replace('{n}', formatNumber(Number(count)))
      : tCount('machine.backup.days', Number(count));
  };
}

/** How often copies are restore-tested, `7d` or `never` as the agent keeps it, in words. */
export function useTestEvery() {
  const { t, tCount } = useI18n();
  return (value: string) => {
    const named = `machine.backup.test.${value}`;
    if (isMessageKey(named)) return t(named);
    const days = /^(\d+)d$/.exec(value);
    return days ? tCount('machine.backup.test.days', Number(days[1])) : value;
  };
}
