import {
  FileText,
  Pencil,
  Play,
  RotateCw,
  Square,
  SquareTerminal,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Loading } from '../frame';
import { Unfold } from '../headed';
import { useI18n } from '../i18n';
import { Line, Lines, Measure, Tile, type Dot } from '../machines/Line';
import { shown } from '../machines/names';
import { useFormats } from '../machines/parts';
import { Rename } from '../machines/Rename';
import { ContextMenuArea, MenuItem } from '../menu';
import { useMenuPress } from '../press';
import { IconButton } from '../controls';
import { Opened, StateLabel, VERB_ICONS, type Open } from './aside';
import { Doors } from './doors';
import {
  act,
  containerHref,
  dockerError,
  idle,
  usePending,
  projectPath,
  rename,
  useDockerChange,
  useStacks,
  type Container,
  type Project,
  type Usage,
} from './data';

export const dotOf = (container: Pick<Container, 'state' | 'failed'>): Exclude<Dot, 'stopped'> =>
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
    <IconButton label={label} disabled={disabled} onClick={onClick}>
      <Icon size={16} aria-hidden />
    </IconButton>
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
        value={usage ? format.space(usage.memory) : null}
      />
      <Tile label={t('machine.chart.network')} value={usage ? format.rate(usage.network) : null} />
    </>
  );
}

/** What a line of Docker goes by, renamed from its menu: a right click or a long press. */
function Renamed({
  host,
  kind,
  name,
  title,
  children,
}: {
  host: string;
  kind: 'stack' | 'container';
  name: string;
  title: string;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const [renaming, setRenaming] = useState(false);
  const renamed = useDockerChange((given: string) => rename(host, kind, name, given));
  const press = useMenuPress();
  return (
    <>
      <ContextMenuArea
        items={
          <MenuItem
            icon={Pencil}
            label={t('computers.rename')}
            onSelect={() => setRenaming(true)}
          />
        }
      >
        <div {...press}>{children}</div>
      </ContextMenuArea>
      {renaming && (
        <Rename
          title={title}
          name={name}
          renamed={renamed}
          said={(error) => dockerError(error, t)}
          onClose={() => setRenaming(false)}
        />
      )}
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
          title={`${shown(each)} · ${each.status}`}
          aria-label={`${shown(each)} · ${t(`docker.state.${each.state}` as 'docker.state.running')}`}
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
    <Renamed host={host} kind="container" name={container.name} title={container.title ?? ''}>
      <Line
        label={shown(container)}
        state={dotOf(container)}
        title={
          <Link
            to={containerHref(host, container.name)}
            className="truncate text-sm hover:underline"
          >
            {shown(container)}
          </Link>
        }
        detail={
          <>
            <Doors doors={container.doors} />
            {container.doors?.length ? ' · ' : ''}
            <span title={container.image}>{container.image}</span>
          </>
        }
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
              disabled={acted.isPending || !running}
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
    </Renamed>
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
  const pending = usePending(host, stack.name, stack.verbs.includes('up'));
  const name = stack.name ? shown(stack) : t('docker.noStack');
  const listed = whole ? stack.containers : stack.containers.filter((each) => each.failed);
  const line = (
    <Line
      label={name}
      state={counts.failed ? 'bad' : counts.running ? 'on' : 'off'}
      title={
        <Unfold open={whole} onToggle={() => setWhole(!whole)}>
          {name}
        </Unfold>
      }
      detail={[stack.title && stack.name, stack.folder].filter(Boolean).join(' · ')}
      actions={stack.verbs.map((verb) => (
        <Action
          key={verb}
          icon={VERB_ICONS[verb]}
          label={t(`docker.verb.${verb}`)}
          disabled={idle(verb, counts, pending.data)}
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
  );
  return (
    <li className="rounded-lg border border-line bg-raised">
      {stack.name ? (
        <Renamed host={host} kind="stack" name={stack.name} title={stack.title}>
          {line}
        </Renamed>
      ) : (
        line
      )}
      {listed.length > 0 && (
        <ul className="divide-y divide-line border-t border-line">
          {listed.map((each) => (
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
