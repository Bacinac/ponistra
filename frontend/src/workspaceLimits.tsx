import { ArrowDownUp, Cpu, HardDrive, MemoryStick, type LucideIcon } from 'lucide-react';
import { Fragment, useId } from 'react';
import { formatSpace } from './explorer';
import { useI18n } from './i18n';
import type { MessageKey } from './i18n/hr';

export interface Limit {
  kind: 'session' | 'week' | 'model';
  name: string | null;
  percent: number;
  resets: string;
}

/** The plan's limits as the workspace last measured them, or why it could not (KR21). */
export interface Usage {
  at: string | null;
  windows: Limit[];
  credits: { used: number; currency: string; using: boolean } | null;
  error: string | null;
}

/** The machine the workspace runs on, as the workspace measured it when it was last read (KR29). */
export interface Host {
  at: string;
  load: number | null;
  cpus: number | null;
  memory: { total: number; available: number } | null;
  swap: { total: number; free: number } | null;
  disk: { total: number; free: number } | null;
  error: string | null;
}

const NAMED: Record<'session' | 'week', MessageKey> = {
  session: 'workspace.limits.session',
  week: 'workspace.limits.week',
};
// As the owner's push says the weekly limit runs out (`notices.LIMITED`).
const NEAR = 80;

// A window's name never takes the meter's room, however long the plan calls it.
const WINDOWS = 'grid-cols-[fit-content(4.5rem)_minmax(0,1fr)_auto_auto]';

export const HEADING = 'text-[11px] font-semibold uppercase tracking-wide text-muted';

function useWhen() {
  const { formatTime, formatShortDay } = useI18n();
  const today = formatShortDay(new Date());
  return (iso: string) => {
    const at = new Date(iso);
    const day = formatShortDay(at);
    return day === today ? formatTime(at) : `${day} ${formatTime(at)}`;
  };
}

/** One account of Claude the workspace keeps, and what the owner chose of it (PJ17). */
export interface Account {
  id: string;
  name: string;
  active: boolean;
  usage: {
    windows: Limit[];
    at: string | null;
    error: string | null;
    /** The windows the account told that the workspace knows no name for. */
    unknown?: string | null;
  } | null;
  standard: boolean;
  off: boolean;
}

/** The cells of one window in a grid whose columns end in its meter, share and reset. */
function Window({ limit, dim = false }: { limit: Limit; dim?: boolean }) {
  const { t, formatNumber } = useI18n();
  const when = useWhen();
  const label = limit.kind === 'model' ? (limit.name ?? '') : t(NAMED[limit.kind]);
  const near = limit.percent >= NEAR;
  const percent = t('workspace.limits.percent').replace(
    '{percent}',
    formatNumber(Math.round(limit.percent)),
  );
  const resets = t('workspace.limits.resets').replace('{when}', when(limit.resets));
  const faded = dim ? 'opacity-40' : '';
  return (
    <>
      <span title={label} className={`truncate leading-4 text-muted ${faded}`}>
        {label}
      </span>
      <span
        role="meter"
        aria-label={label}
        aria-valuenow={limit.percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={`${percent}, ${resets}`}
        className={`h-2 min-w-6 overflow-hidden rounded-full bg-line ${faded}`}
      >
        <span
          className={`block h-full rounded-full ${near ? 'bg-danger' : 'bg-accent'}`}
          style={{ width: `${Math.min(100, limit.percent)}%` }}
        />
      </span>
      <span
        className={`text-right leading-4 tabular-nums ${near ? 'font-semibold text-danger' : ''} ${faded}`}
      >
        {percent}
      </span>
      <span className={`text-right leading-4 whitespace-nowrap text-muted tabular-nums ${faded}`}>
        {when(limit.resets)}
      </span>
    </>
  );
}

/** When the limits were measured, measuring them again on a press. */
function Measured({
  at,
  onMeasure,
  measuring,
}: {
  at: string | null;
  onMeasure?: () => void;
  measuring: boolean;
}) {
  const { t } = useI18n();
  const when = useWhen();
  return (
    <button
      type="button"
      onClick={() => onMeasure?.()}
      disabled={!onMeasure || measuring}
      title={t('workspace.limits.measure')}
      aria-busy={measuring}
      className={`ml-auto rounded text-[11px] text-muted tabular-nums hover:text-accent disabled:hover:text-muted ${measuring ? 'animate-pulse' : ''}`}
    >
      {t('workspace.limits.measured')} {at ? when(at) : '–'}
    </button>
  );
}

export function Limits({
  usage,
  heading: named,
  onMeasure,
  measuring = false,
}: {
  usage: Usage | null;
  heading: string;
  onMeasure?: () => void;
  measuring?: boolean;
}) {
  const { t, formatNumber } = useI18n();
  const heading = useId();
  if (!usage) return null;
  return (
    <section aria-labelledby={heading} className="flex flex-col gap-1.5 text-xs">
      <div className="flex items-baseline gap-2">
        <h3 id={heading} className={HEADING}>
          {named}
        </h3>
        <Measured at={usage.at} onMeasure={onMeasure} measuring={measuring} />
      </div>
      <div
        onClick={() => !measuring && onMeasure?.()}
        title={t('workspace.limits.measure')}
        className={`grid ${WINDOWS} items-center gap-x-2 gap-y-1 ${onMeasure ? 'cursor-pointer' : ''}`}
      >
        {usage.windows.map((limit) => (
          <Window key={`${limit.kind} ${limit.name ?? ''}`} limit={limit} />
        ))}
      </div>
      {usage.credits && (
        <p className={usage.credits.using ? 'font-semibold text-danger' : 'text-muted'}>
          {t(usage.credits.using ? 'workspace.limits.spending' : 'workspace.limits.credits')}{' '}
          <span className="tabular-nums">
            {formatNumber(usage.credits.used)} {usage.credits.currency}
          </span>
        </p>
      )}
      {usage.error && (
        <p className="text-danger" title={usage.error}>
          {t('workspace.limits.unread')}
        </p>
      )}
    </section>
  );
}

/** Each Claude account's limits under its name, the one chats run on marked; the name switches the
    account off and on, and the rule chooses among those left on (PJ17). */
export function AccountLimits({
  accounts,
  heading: named,
  onChoose,
  choosing = false,
  onMeasure,
  measuring = false,
}: {
  accounts: Account[];
  heading: string;
  onChoose: (asked: { key: string; off: boolean }) => void;
  choosing?: boolean;
  onMeasure?: () => void;
  measuring?: boolean;
}) {
  const { t } = useI18n();
  const heading = useId();
  const on = accounts.filter((account) => !account.off);
  const at =
    accounts
      .map((account) => account.usage?.at ?? null)
      .filter((each): each is string => each !== null)
      .sort()
      .at(-1) ?? null;
  return (
    <section aria-labelledby={heading} className="flex flex-col gap-1.5 text-xs">
      <div className="flex items-center gap-2">
        <h3 id={heading} className={HEADING}>
          {named}
        </h3>
        <Measured at={at} onMeasure={onMeasure} measuring={measuring} />
      </div>
      <div
        onClick={() => !measuring && onMeasure?.()}
        title={t('workspace.limits.measure')}
        className={`grid ${WINDOWS} items-center gap-x-2 gap-y-1 ${onMeasure ? 'cursor-pointer' : ''}`}
      >
        {accounts.map((account, index) => {
          const windows = account.usage?.windows ?? [];
          const error = account.usage?.error ?? account.usage?.unknown ?? null;
          return (
            <Fragment key={account.id}>
              <h4
                aria-current={account.active || undefined}
                className={`col-span-4 flex min-w-0 items-center gap-1 text-[11px] leading-4 font-semibold ${index > 0 ? 'mt-1' : ''} ${account.active ? 'text-ink' : 'text-muted'}`}
              >
                <button
                  type="button"
                  aria-pressed={!account.off}
                  disabled={choosing || (!account.off && on.length === 1)}
                  onClick={(event) => {
                    event.stopPropagation();
                    onChoose({ key: account.id, off: !account.off });
                  }}
                  className="flex min-w-0 items-center gap-1 rounded font-semibold hover:text-accent disabled:hover:text-inherit"
                >
                  <span
                    aria-hidden
                    className={`size-1.5 shrink-0 rounded-full ${account.off ? 'border border-control' : 'bg-accent'}`}
                  />
                  <span className="truncate">{account.name}</span>
                </button>
              </h4>
              {windows.map((limit) => (
                <Window key={`${limit.kind} ${limit.name ?? ''}`} limit={limit} dim={account.off} />
              ))}
              {(error || windows.length === 0) && (
                <span
                  className={`col-span-4 ${error ? 'text-danger' : 'text-muted'}`}
                  title={error ?? undefined}
                >
                  {error ? t('workspace.limits.unread') : '–'}
                </span>
              )}
            </Fragment>
          );
        })}
      </div>
    </section>
  );
}

const FULL = 90;

interface Measure {
  key: string;
  icon: LucideIcon;
  label: MessageKey;
  percent: number;
  detail: string;
}

export function Machine({
  host,
  onMeasure,
  measuring = false,
}: {
  host: Host | null;
  onMeasure?: () => void;
  measuring?: boolean;
}) {
  const { t, formatNumber, formatAmount } = useI18n();
  const when = useWhen();
  const heading = useId();
  if (!host) return null;
  const size = (bytes: number) => formatSpace(bytes, formatAmount);
  const shown: Measure[] = [];
  if (host.load !== null && host.cpus)
    shown.push({
      key: 'cpu',
      icon: Cpu,
      label: 'workspace.host.cpu',
      percent: (host.load / host.cpus) * 100,
      detail: t('workspace.host.load')
        .replace('{load}', formatNumber(Math.round(host.load * 100) / 100))
        .replace('{cpus}', formatNumber(host.cpus)),
    });
  const used = (key: string, icon: LucideIcon, label: MessageKey, total: number, free: number) =>
    shown.push({
      key,
      icon,
      label,
      percent: ((total - free) / total) * 100,
      detail: t('workspace.host.used')
        .replace('{used}', size(total - free))
        .replace('{total}', size(total)),
    });
  if (host.memory)
    used('memory', MemoryStick, 'workspace.host.memory', host.memory.total, host.memory.available);
  if (host.swap) used('swap', ArrowDownUp, 'workspace.host.swap', host.swap.total, host.swap.free);
  if (host.disk) used('disk', HardDrive, 'workspace.host.disk', host.disk.total, host.disk.free);
  return (
    <section aria-labelledby={heading} className="flex flex-col gap-1.5 text-xs">
      <h3 id={heading} className={HEADING}>
        {t('workspace.host')}
      </h3>
      {host.error ? (
        <p className="text-danger" title={host.error}>
          {t('workspace.host.unread')}
        </p>
      ) : (
        <button
          type="button"
          onClick={() => onMeasure?.()}
          disabled={!onMeasure || measuring}
          aria-busy={measuring}
          title={`${t('workspace.host.measure')} (${t('workspace.limits.measured')} ${when(host.at)})`}
          className={`flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded text-left text-muted hover:text-ink disabled:hover:text-muted ${measuring ? 'animate-pulse' : ''}`}
        >
          {shown.map(({ key, icon: Icon, label, percent, detail }) => (
            <span
              key={key}
              title={`${t(label)}: ${detail}`}
              className={`inline-flex items-center gap-1 tabular-nums ${percent >= FULL ? 'font-semibold text-danger' : ''}`}
            >
              <Icon size={14} aria-hidden />
              <span className="sr-only">{t(label)}</span>
              {t('workspace.limits.percent').replace(
                '{percent}',
                formatNumber(Math.round(percent)),
              )}
            </span>
          ))}
        </button>
      )}
    </section>
  );
}
