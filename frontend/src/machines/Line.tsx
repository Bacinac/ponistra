import { Circle } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useI18n } from '../i18n';
import { Sparkline } from './Chart';
import { Meter, useFormats } from './parts';

export type Dot = 'on' | 'off' | 'stopped' | 'bad';

const DOTS: Record<Dot, string> = {
  on: 'fill-accent text-accent',
  off: 'text-muted',
  stopped: 'fill-stopped text-stopped',
  bad: 'fill-danger text-danger',
};

export function StateDot({ state }: { state: Dot }) {
  return <Circle size={8} aria-hidden className={`shrink-0 ${DOTS[state]}`} />;
}

// Whole class names, as Tailwind reads them from the source.
const LINE = 'grid gap-x-4 gap-y-1 px-4';
const NAMED = '@min-[54rem]:grid-cols-[minmax(11rem,1fr)_minmax(0,4fr)]';
const ACTED = '@min-[54rem]:grid-cols-[minmax(11rem,1fr)_minmax(0,2.5fr)_9rem]';
const COLUMNS = {
  4: 'grid-cols-2 @lg:grid-cols-4 @min-[54rem]:grid-cols-[1fr_1fr_1fr_2fr]',
  7: 'grid-cols-2 @lg:grid-cols-4 @min-[54rem]:grid-cols-7',
};

/** Lines under one heading, which names their measures once; where the lines have no room for one
 * row each measure carries its own name. */
export function Lines({
  heads,
  actions,
  children,
}: {
  /** The names of the measures, four where the lines have buttons and seven where they do not. */
  heads: string[];
  actions?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="@container">
      <div
        aria-hidden
        className={`hidden pb-1 text-xs text-muted @min-[54rem]:grid ${LINE} ${actions ? ACTED : NAMED}`}
      >
        <span />
        <div className={`grid items-end gap-x-4 ${COLUMNS[actions ? 4 : 7]}`}>
          {heads.map((head) => (
            <span key={head}>{head}</span>
          ))}
        </div>
      </div>
      {children}
    </div>
  );
}

/** One thing that runs, a server, a Docker host, a stack or a container, the same everywhere: what
 * it is, its measures in columns that stand under one another, and its buttons. */
export function Line({
  label,
  state,
  title,
  detail,
  actions,
  children,
}: {
  label: string;
  state: Dot;
  title: ReactNode;
  detail?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <article aria-label={label} className={`py-1.5 ${LINE} ${actions ? ACTED : NAMED}`}>
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-2">
          <StateDot state={state} />
          {title}
        </div>
        {detail && <div className="truncate pl-4 text-xs text-muted">{detail}</div>}
      </div>
      <div className={`grid gap-x-4 gap-y-1 ${COLUMNS[actions ? 4 : 7]}`}>{children}</div>
      {actions && <div className="flex items-center @min-[54rem]:justify-end">{actions}</div>}
    </article>
  );
}

/** One measure, the way to its detail where it has one; a null value is one nobody told. */
export function Tile({
  to,
  label,
  value,
  bad,
  children,
}: {
  to?: string;
  label: string;
  value: string | null;
  bad?: boolean;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const inside = (
    <>
      {/* Where the label and the value have no room side by side the value goes under the label,
          as a cut label or value would not read. */}
      <span className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="text-xs text-muted @min-[54rem]:sr-only">{label}</span>
        <span
          className={`text-sm whitespace-nowrap tabular-nums ${value === null ? 'text-muted' : bad ? 'text-danger' : ''}`}
          title={value === null ? t('computers.unsaid') : undefined}
        >
          {value ?? '—'}
        </span>
      </span>
      {children}
    </>
  );
  const shape = '-mx-2 flex min-w-0 flex-col rounded px-2 py-0.5';
  return to ? (
    <Link to={to} className={`${shape} hover:bg-hover`}>
      {inside}
    </Link>
  ) : (
    <div className={shape}>{inside}</div>
  );
}

/** A space, of a disk or a pool: what it holds of what it has in GB, how full as a bar, and
 * its name. */
export function SpaceTile({
  to,
  label,
  space,
  bad,
}: {
  to?: string;
  label: string;
  space: { name: string; used: number; size: number } | null | undefined;
  bad?: boolean;
}) {
  const format = useFormats();
  return (
    <Tile
      to={to}
      label={label}
      value={space ? format.taken(space.used, space.size) : null}
      bad={bad}
    >
      {space && (
        <>
          <Meter
            share={space.size ? (space.used / space.size) * 100 : 0}
            label={`${label} ${space.name}`}
            said={null}
            narrow
          />
          <span className="truncate text-xs text-muted">{space.name}</span>
        </>
      )}
    </Tile>
  );
}

/** A measure with its recent course below. */
export function Measure({
  values,
  top,
  ...tile
}: {
  to?: string;
  label: string;
  value: string | null;
  values: number[] | null | undefined;
  top?: number;
}) {
  const { t } = useI18n();
  return (
    <Tile {...tile}>
      {values && (
        <Sparkline values={values} label={`${tile.label}, ${t('computers.course')}`} top={top} />
      )}
    </Tile>
  );
}
