import {
  ArrowDownToLine,
  Container as Boxed,
  Download,
  FileText,
  Play,
  RotateCw,
  Server,
  Square,
  SquareTerminal,
  type LucideIcon,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError } from '../api';
import { useSession } from '../auth';
import { ConfirmDialog } from '../dialogs';
import { useI18n } from '../i18n';
import { shown } from '../machines/names';
import { ActionsMenu, MenuItem, MenuSeparator } from '../menu';
import { button } from '../styles';
import {
  act,
  dockerError,
  hostHref,
  idle,
  isGuestHost,
  stackPath,
  useDockerChange,
  useDockerHosts,
  useReached,
  useStack,
  VERBS,
  type Container,
  type Verb,
} from './data';
import { LogsDialog, OutputDialog, ShellDialog } from './panels';
import { Button, Status } from '../controls';
import type { Said } from '../machines/Line';

export const VERB_ICONS: Record<Verb, LucideIcon> = {
  up: Play,
  pull: Download,
  restart: RotateCw,
  stop: Square,
  down: ArrowDownToLine,
  start: Play,
};

/** What a page opened over itself: a verb for the stack `at` an address, under the name it is
 * asked by, with the containers it removes; or a container's log or shell. */
export type Open =
  | { type: 'verb'; verb: Verb; at: string; name: string; strays?: string[] }
  | { type: 'logs' | 'shell'; container: Pick<Container, 'id' | 'name' | 'title'> }
  | null;

/** Asked before it runs: what stops a stack, and what removes containers along the way. */
const asks = (open: Open) =>
  open?.type === 'verb' &&
  (['stop', 'down'].includes(open.verb) || (open.verb === 'up' && Boolean(open.strays?.length)));

/** The state of a container as a word and a colour, the same in every list of Docker. */
/** A container's state with its words: failed, running, stopped on purpose, made or under way. */
export function useContainerSaid() {
  const { t } = useI18n();
  return (container: Pick<Container, 'state' | 'failed'> & { status?: string }): Said => {
    const { state, failed } = container;
    // Docker says unhealthy only in its status, the container's state being running all the same.
    const shown = failed && state === 'running' ? 'unhealthy' : state;
    const label = [t(`docker.state.${shown}` as 'docker.state.running'), container.status]
      .filter(Boolean)
      .join(' · ');
    if (failed || shown === 'dead') return { state: 'critical', label };
    if (shown === 'running') return { state: 'running', label };
    if (shown === 'exited' || shown === 'paused') return { state: 'stopped', label };
    return { state: shown === 'created' ? 'off' : 'busy', label };
  };
}

export function StateLabel({
  container,
}: {
  container: Pick<Container, 'state' | 'failed'> & { status?: string };
}) {
  const said = useContainerSaid();
  return <Status {...said(container)} />;
}

/** What a container does from its row: its log, a shell in it, start, stop, restart. */
function ContainerMenu({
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
  const run = (action: string) => acted.mutate(action, { onError: onFailed });
  const running = container.state === 'running';
  return (
    <ActionsMenu>
      <MenuItem
        icon={FileText}
        label={t('docker.logs')}
        onSelect={() => onOpen({ type: 'logs', container })}
      />
      <MenuItem
        icon={SquareTerminal}
        label={t('docker.shell')}
        disabled={!running}
        onSelect={() => onOpen({ type: 'shell', container })}
      />
      <MenuSeparator />
      {running ? (
        <MenuItem icon={Square} label={t('docker.stop')} onSelect={() => run('stop')} />
      ) : (
        <MenuItem icon={Play} label={t('docker.start')} onSelect={() => run('start')} />
      )}
      <MenuItem
        icon={RotateCw}
        label={t('docker.restart')}
        disabled={!running}
        onSelect={() => run('restart')}
      />
    </ActionsMenu>
  );
}

export function Opened({ host, open, onClose }: { host: string; open: Open; onClose: () => void }) {
  const { t } = useI18n();
  const [agreed, setAgreed] = useState<Open>(null);
  // The dialog closes itself in the very click that agrees.
  const agreeing = useRef<Open>(null);
  if (open === null) return null;
  if (open.type === 'verb') {
    const verb = t(`docker.verb.${open.verb}`);
    if (asks(open) && agreed !== open)
      return (
        <ConfirmDialog
          heading={`${verb}: ${open.name}`}
          confirmLabel={verb}
          onConfirm={() => {
            agreeing.current = open;
            setAgreed(open);
          }}
          onClose={() => agreeing.current !== open && onClose()}
        >
          {open.verb === 'up'
            ? t('docker.strays').replace('{names}', open.strays!.join(', '))
            : t(`docker.warning.${open.verb as 'stop' | 'down'}`)}
        </ConfirmDialog>
      );
    return <OutputDialog at={open.at} verb={open.verb} onClose={onClose} />;
  }
  const Dialog = open.type === 'logs' ? LogsDialog : ShellDialog;
  return (
    <Dialog
      host={host}
      container={open.container.id}
      name={shown(open.container)}
      onClose={onClose}
    />
  );
}

/** Beside a folder of a Docker host's files (D55): the stack its compose file makes, its
 * containers and what compose does with it; at the files' root, the way to the host. A location's
 * only an administrator sees, as Docker on a host is root on it; a guest's who manages its machine
 * (DT9), as its files are root's in it too, and nothing in a guest without Docker. */
export function ContainersAside({
  host,
  path,
  listedAt,
}: {
  host: string;
  path: string;
  listedAt: number;
}) {
  const { t } = useI18n();
  const admin = Boolean(useSession().data?.user?.is_admin);
  const hosts = useDockerHosts(admin && !isGuestHost(host));
  const known =
    isGuestHost(host) || (hosts.data?.hosts.some((each) => each.location === host) ?? false);
  const stack = useStack(host, path, known, listedAt);
  // A folder without a compose file does not tell whether the guest has Docker at all.
  const reached = useReached(host, isGuestHost(host) && path === '' && stack.data?.file === null);
  const [open, setOpen] = useState<Open>(null);
  const [failed, setFailed] = useState<Error | null>(null);
  const navigate = useNavigate();
  const codeOf = (error: Error | null) => (error instanceof ApiError && error.code) || '';
  // Only a guest is asked whether it has Docker; one that is not running cannot tell.
  const none =
    isGuestHost(host) &&
    (codeOf(stack.error) === 'docker_missing' ||
      ['docker_missing', 'docker_guest_not_running'].includes(codeOf(reached.error)));
  if (!known || none) return null;
  const toHost = (
    <Link to={hostHref(host)} className={button}>
      <Server size={16} aria-hidden />
      {t('docker.host')}
    </Link>
  );
  if (stack.error)
    return (
      <section
        aria-label={t('docker.stack')}
        className="flex w-full flex-col gap-2 border-b border-line pb-3"
      >
        <p className="text-sm whitespace-pre-wrap text-danger">{dockerError(stack.error, t)}</p>
        {path === '' && <div>{toHost}</div>}
      </section>
    );
  if (!stack.data?.file)
    return path === '' && stack.isSuccess && !reached.isLoading ? toHost : null;
  const { file, containers, said, changed } = stack.data;
  const counts = {
    total: containers.length,
    running: containers.filter((each) => each.state === 'running').length,
  };
  const run = (verb: Verb) =>
    setOpen({ type: 'verb', verb, at: stackPath(host, path), name: path.split('/').pop() || file });
  return (
    <section
      aria-label={t('docker.stack')}
      className="flex w-full flex-col gap-2 border-b border-line pb-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Boxed size={18} aria-hidden className="text-muted" />
        <h2 className="min-w-0 flex-1 truncate font-semibold">
          {t('docker.stack')} <span className="font-normal text-muted">· {file}</span>
        </h2>
        <Button tone="primary" disabled={idle('up', counts, changed)} onClick={() => run('up')}>
          <Play size={16} aria-hidden />
          {t('docker.verb.up')}
        </Button>
        <ActionsMenu>
          {VERBS.filter((verb) => verb !== 'up').map((verb) => (
            <MenuItem
              key={verb}
              icon={VERB_ICONS[verb]}
              label={t(`docker.verb.${verb}`)}
              disabled={idle(verb, counts)}
              onSelect={() => run(verb)}
            />
          ))}
          <MenuSeparator />
          <MenuItem
            icon={Server}
            label={t('docker.host')}
            onSelect={() => navigate(hostHref(host))}
          />
        </ActionsMenu>
      </div>
      {failed && (
        <p className="text-sm whitespace-pre-wrap text-danger">{dockerError(failed, t)}</p>
      )}
      {changed === null && (
        <p className="text-sm text-danger">
          {t(isGuestHost(host) ? 'docker.changeUnknownGuest' : 'docker.changeUnknownKey')}
        </p>
      )}
      {said.length > 0 && (
        <p className="text-xs whitespace-pre-wrap text-muted">{said.join('\n')}</p>
      )}
      {containers.length === 0 ? (
        <p className="text-sm text-muted">{t('docker.stackDown')}</p>
      ) : (
        <ul className="divide-y divide-line rounded border border-line">
          {containers.map((container) => (
            <li key={container.id} className="flex items-center gap-2 px-3 py-1.5">
              <div className="min-w-0 flex-1">
                <p className="truncate">{container.service || container.name}</p>
                <p className="truncate text-xs text-muted">
                  {[container.name, container.status, ...container.ports]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <StateLabel container={container} />
              <ContainerMenu
                host={host}
                container={container}
                onOpen={setOpen}
                onFailed={setFailed}
              />
            </li>
          ))}
        </ul>
      )}
      <Opened host={host} open={open} onClose={() => setOpen(null)} />
    </section>
  );
}
