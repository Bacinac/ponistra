import {
  ChevronRight,
  FileText,
  Play,
  RotateCw,
  Square,
  SquareTerminal,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Loading } from '../frame';
import { useI18n } from '../i18n';
import { Line, Lines, Measure, Tile, type Dot } from '../machines/Line';
import { useFormats } from '../machines/parts';
import { iconButton } from '../styles';
import { Opened, StateLabel, VERB_ICONS, type Open } from './aside';
import {
  act,
  containerHref,
  dockerError,
  projectPath,
  useDockerChange,
  useStacks,
  type Container,
  type Project,
  type Usage,
} from './data';

export const dotOf = (container: Pick<Container, 'state' | 'failed'>): Dot =>
  container.failed ? 'bad' : container.state === 'running' ? 'on' : 'off';

function Action({
  icon: Icon,
  label,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`${iconButton} disabled:opacity-40`}
    >
      <Icon size={16} aria-hidden />
    </button>
  );
}

/** The least processor share, in percent of the host, drawn over the whole height: below it a
 * container at rest would look busy. */
const IDLE = 5;

/** What containers take, in the columns of every line of Docker. */
function Taken({ usage }: { usage: Usage | null | undefined }) {
  const { t } = useI18n();
  const format = useFormats();
  return (
    <>
      <Measure
        label={t('machine.resource.cpu')}
        value={usage ? format.percent(usage.cpu) : null}
        values={usage?.history.cpu}
        top={Math.max(IDLE, ...(usage?.history.cpu ?? []))}
      />
      <Tile
        label={t('machine.resource.memory')}
        value={usage ? format.bytes(usage.memory) : null}
      />
      <Tile label={t('machine.chart.network')} value={usage ? format.rate(usage.network) : null} />
    </>
  );
}

/** A mark for each container, coloured by its state, each the way to its page. */
function Marks({ host, containers }: { host: string; containers: Container[] }) {
  const { t } = useI18n();
  const colour = { on: 'bg-accent', off: 'border border-muted', bad: 'bg-danger' };
  return (
    <span className="flex flex-wrap gap-0.5 py-0.5">
      {containers.map((each) => (
        <Link
          key={each.id}
          to={containerHref(host, each.name)}
          tabIndex={-1}
          title={`${each.name} · ${each.status}`}
          aria-label={`${each.name} · ${t(`docker.state.${each.state}` as 'docker.state.running')}`}
          className={`size-2 rounded-xs hover:outline-2 hover:outline-ink ${colour[dotOf(each)]}`}
        />
      ))}
    </span>
  );
}

function ContainerLine({
  host,
  container,
  onOpen,
  onFailed,
}: {
  host: string;
  container: Container;
  onOpen: (open: Open) => void;
  onFailed: (error: Error | null) => void;
}) {
  const { t } = useI18n();
  const acted = useDockerChange((action: string) => {
    onFailed(null);
    return act(host, container.id, action);
  });
  const run = (action: string) => () => acted.mutate(action, { onError: onFailed });
  const running = container.state === 'running';
  return (
    <Line
      label={container.name}
      state={dotOf(container)}
      title={
        <Link to={containerHref(host, container.name)} className="truncate text-sm hover:underline">
          {container.name}
        </Link>
      }
      detail={<span title={container.image}>{container.image}</span>}
      actions={
        <>
          <Action
            icon={FileText}
            label={t('docker.logs')}
            onClick={() => onOpen({ type: 'logs', container })}
          />
          <Action
            icon={SquareTerminal}
            label={t('docker.shell')}
            disabled={!running}
            onClick={() => onOpen({ type: 'shell', container })}
          />
          <Action
            icon={RotateCw}
            label={t('docker.restart')}
            disabled={acted.isPending}
            onClick={run('restart')}
          />
          {running ? (
            <Action
              icon={Square}
              label={t('docker.stop')}
              disabled={acted.isPending}
              onClick={run('stop')}
            />
          ) : (
            <Action
              icon={Play}
              label={t('docker.start')}
              disabled={acted.isPending}
              onClick={run('start')}
            />
          )}
        </>
      }
    >
      <Taken usage={container.usage} />
      <div className="flex min-w-0 flex-col py-0.5">
        <StateLabel container={container} />
        <span className="truncate text-xs text-muted" title={container.status}>
          {container.status}
        </span>
      </div>
    </Line>
  );
}

function StackLine({
  host,
  stack,
  onOpen,
  onFailed,
}: {
  host: string;
  stack: Project;
  onOpen: (open: Open) => void;
  onFailed: (error: Error | null) => void;
}) {
  const { t, formatNumber } = useI18n();
  const [whole, setWhole] = useState(false);
  const { counts } = stack;
  const name = stack.name || t('docker.noStack');
  const shown = whole ? stack.containers : stack.containers.filter((each) => each.failed);
  return (
    <li className="rounded-lg border border-line bg-raised">
      <Line
        label={name}
        state={counts.failed ? 'bad' : counts.running ? 'on' : 'off'}
        title={
          <button
            type="button"
            aria-expanded={whole}
            onClick={() => setWhole(!whole)}
            className="flex min-w-0 items-center gap-1 font-semibold hover:underline"
          >
            <span className="truncate">{name}</span>
            <ChevronRight
              size={16}
              aria-hidden
              className={`shrink-0 text-muted ${whole ? 'rotate-90' : ''}`}
            />
          </button>
        }
        detail={stack.folder}
        actions={stack.verbs.map((verb) => (
          <Action
            key={verb}
            icon={VERB_ICONS[verb]}
            label={t(`docker.verb.${verb}`)}
            onClick={() =>
              onOpen({
                type: 'verb',
                verb,
                at: projectPath(host, stack.name),
                name,
                strays: stack.strays,
              })
            }
          />
        ))}
      >
        <Taken usage={stack.usage} />
        <Tile
          label={t('docker.kind.containers')}
          value={`${formatNumber(counts.running)} / ${formatNumber(counts.total)}`}
          bad={counts.failed > 0}
        >
          <Marks host={host} containers={stack.containers} />
        </Tile>
      </Line>
      {shown.length > 0 && (
        <ul className="divide-y divide-line border-t border-line">
          {shown.map((each) => (
            <li key={each.id}>
              <ContainerLine host={host} container={each} onOpen={onOpen} onFailed={onFailed} />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** A Docker host's containers, a line for each stack: its failed containers below it, all of them
 * once it is opened. */
export function Stacks({ host }: { host: string }): ReactNode {
  const { t } = useI18n();
  const stacks = useStacks(host);
  const [open, setOpen] = useState<Open>(null);
  const [failed, setFailed] = useState<Error | null>(null);
  if (stacks.isPending) return <Loading />;
  const failure = failed ?? stacks.error;
  return (
    <div className="flex flex-col gap-2">
      {failure && (
        <p className="text-sm whitespace-pre-wrap text-danger">{dockerError(failure, t)}</p>
      )}
      <Lines
        actions
        heads={[
          t('machine.resource.cpu'),
          t('machine.resource.memory'),
          t('machine.chart.network'),
          t('docker.kind.containers'),
        ]}
      >
        <ul aria-label={t('docker.stacks')} className="flex flex-col gap-2">
          {stacks.data?.map((each) => (
            <StackLine
              key={each.name}
              host={host}
              stack={each}
              onOpen={setOpen}
              onFailed={setFailed}
            />
          ))}
        </ul>
      </Lines>
      <Opened host={host} open={open} onClose={() => setOpen(null)} />
    </div>
  );
}
