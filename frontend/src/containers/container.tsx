import { FileText, Pause, Pencil, Play, Trash2, Zap } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation } from '@tanstack/react-query';
import { useSession } from '../auth';
import { ConfirmDialog } from '../dialogs';
import { Loading } from '../frame';
import { useI18n } from '../i18n';
import { Load } from '../machines/Load';
import { shown } from '../machines/names';
import { Rename } from '../machines/Rename';
import { ActionsMenu, ContextMenuArea, MenuItem, MenuSeparator } from '../menu';
import { useMenuPress } from '../press';
import { Fact, Facts, table, useFormats } from '../machines/parts';
import { BackLink, Button, Tabs } from '../controls';
import { button } from '../styles';
import { Opened, StateLabel, type Open } from './aside';
import {
  act,
  dockerError,
  environmentOf,
  isGuestHost,
  pageOf,
  removeHeld,
  rename,
  useContainer,
  useDockerChange,
  type Detail,
} from './data';
import { Doors } from './doors';
import { useHostParam } from './host';
import { Logs } from './panels';

type Asking = 'kill' | 'remove' | null;

/** One container (RC44): its state and everything done with it, its load, then its log and what
 * its record tells, one kind at a time. */
export function ContainerView() {
  const { t } = useI18n();
  const host = useHostParam();
  const { name = '' } = useParams();
  const admin = useSession().data?.user?.is_admin;
  const found = useContainer(host, name);
  if (admin === false && !isGuestHost(host)) return <Navigate to="/computers" replace />;
  return (
    <div className="flex w-full flex-col gap-4">
      <BackLink to={pageOf(host)}>
        {isGuestHost(host) ? host.split('/')[1] : t('docker.host')}
      </BackLink>
      {found.isPending && <Loading />}
      {found.error && (
        <p className="text-sm whitespace-pre-wrap text-danger">{dockerError(found.error, t)}</p>
      )}
      {found.data && <Parts key={found.data.id} host={host} container={found.data} />}
    </div>
  );
}

function Parts({ host, container }: { host: string; container: Detail }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [open, setOpen] = useState<Open>(null);
  const [asking, setAsking] = useState<Asking>(null);
  const acted = useDockerChange((action: string) => act(host, container.id, action));
  const removed = useDockerChange(() => removeHeld(host, 'containers', container.id));
  const [renaming, setRenaming] = useState(false);
  const renamed = useDockerChange((title: string) =>
    rename(host, 'container', container.name, title),
  );
  const press = useMenuPress();
  const tab = useSearchParams()[0].get('tab') ?? undefined;
  const { state } = container;
  const running = state === 'running';
  const paused = state === 'paused';
  const alive = running || paused || state === 'restarting';
  const busy = acted.isPending || removed.isPending;
  const failure = acted.error ?? removed.error;
  const run = (action: string) => () => acted.mutate(action);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <ContextMenuArea
            items={
              <MenuItem
                icon={Pencil}
                label={t('computers.rename')}
                onSelect={() => setRenaming(true)}
              />
            }
          >
            <h2
              {...press}
              className="flex items-center gap-3 text-lg font-semibold select-none [-webkit-touch-callout:none]"
            >
              <span className="truncate">{shown(container)}</span>
              <StateLabel container={container} />
            </h2>
          </ContextMenuArea>
          {renaming && (
            <Rename
              title={container.title ?? ''}
              name={container.name}
              renamed={renamed}
              said={(error) => dockerError(error, t)}
              onClose={() => setRenaming(false)}
            />
          )}
          <p className="truncate text-sm text-muted">
            {[container.project, container.image].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={!running} onClick={() => setOpen({ type: 'shell', container })}>
            {t('docker.shell')}
          </Button>
          <Button disabled={busy || alive} onClick={run('start')}>
            {t('docker.start')}
          </Button>
          <Button disabled={busy || !alive} onClick={run('restart')}>
            {t('docker.restart')}
          </Button>
          <Button disabled={busy || !alive} onClick={run('stop')}>
            {t('docker.stop')}
          </Button>
          <ActionsMenu>
            {paused ? (
              <MenuItem
                icon={Play}
                label={t('docker.unpause')}
                disabled={busy}
                onSelect={run('unpause')}
              />
            ) : (
              <MenuItem
                icon={Pause}
                label={t('docker.pause')}
                disabled={busy || !running}
                onSelect={run('pause')}
              />
            )}
            <MenuItem
              icon={Zap}
              label={t('docker.kill')}
              disabled={busy || !alive}
              onSelect={() => setAsking('kill')}
            />
            <MenuSeparator />
            <MenuItem
              icon={Trash2}
              label={t('docker.remove')}
              disabled={busy || alive}
              onSelect={() => setAsking('remove')}
            />
          </ActionsMenu>
        </div>
      </div>
      {failure && (
        <p className="text-sm whitespace-pre-wrap text-danger">{dockerError(failure, t)}</p>
      )}
      {container.history.length > 1 && (
        <section aria-label={t('machine.page.pressure')}>
          <Load points={container.history} memory={container.memory_limit ?? undefined} />
        </section>
      )}
      <Tabs
        key={tab}
        label={shown(container)}
        initial={tab}
        tabs={[
          {
            id: 'logs',
            label: t('docker.logs'),
            // A container started anew writes a new log.
            content: () => (
              <Logs
                key={container.started}
                host={host}
                container={container.id}
                label={t('docker.logs')}
              />
            ),
          },
          {
            id: 'details',
            label: t('machine.guest.details'),
            content: () => <Details container={container} />,
          },
          {
            id: 'networks',
            label: t('docker.kind.networks'),
            content: () => <Networks container={container} />,
          },
          {
            id: 'volumes',
            label: t('docker.kind.volumes'),
            content: () => (
              <Pairs
                rows={container.mounts.map((each) => [
                  each.target,
                  [each.source, !each.writable && t('docker.readOnly')].filter(Boolean).join(' · '),
                ])}
              />
            ),
          },
          {
            id: 'environment',
            label: t('docker.environment'),
            content: () => <Environment host={host} container={container} />,
          },
          {
            id: 'labels',
            label: t('docker.labels'),
            content: () => <Pairs rows={Object.entries(container.labels)} />,
          },
        ]}
      />
      <Opened host={host} open={open} onClose={() => setOpen(null)} />
      {asking && (
        <ConfirmDialog
          heading={t(asking === 'kill' ? 'docker.killTitle' : 'docker.removeTitle')}
          confirmLabel={t(asking === 'kill' ? 'docker.kill' : 'docker.remove')}
          onConfirm={() =>
            asking === 'kill'
              ? acted.mutate('kill')
              : removed.mutate(undefined, { onSuccess: () => void navigate(pageOf(host)) })
          }
          onClose={() => setAsking(null)}
        >
          <strong>{container.name}</strong>
        </ConfirmDialog>
      )}
    </>
  );
}

function Pairs({ rows }: { rows: [string, ReactNode][] }) {
  const { t } = useI18n();
  if (rows.length === 0) return <p className="text-sm text-muted">{t('docker.empty')}</p>;
  return (
    <div className="overflow-x-auto">
      <table className={table}>
        <tbody>
          {rows.map(([name, value]) => (
            <tr key={name}>
              <th scope="row" className="font-mono text-xs">
                {name}
              </th>
              <td className="font-mono text-xs break-all">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Details({ container }: { container: Detail }) {
  const { t } = useI18n();
  const format = useFormats();
  const limits = [
    container.cpu_limit && `${format.number(container.cpu_limit)} ${t('machine.cores')}`,
    container.memory_limit && format.space(container.memory_limit),
  ].filter(Boolean);
  return (
    <Facts>
      <Fact label="machine.name.technical">
        <span className="font-mono text-xs">{container.name}</span>
      </Fact>
      <Fact label="docker.image">
        {container.image}
        <span className="block font-mono text-xs text-muted">{container.image_id}</span>
      </Fact>
      {container.project && (
        <Fact label="docker.stack">
          {[container.project, container.service].filter(Boolean).join(' / ')}
          <span className="block font-mono text-xs text-muted">{container.folder}</span>
        </Fact>
      )}
      <Fact label="docker.created">{format.date(container.created)}</Fact>
      <Fact label="docker.started">{format.date(container.started)}</Fact>
      {container.finished && <Fact label="docker.finished">{format.date(container.finished)}</Fact>}
      {container.exit_code !== null && (
        <Fact label="docker.exitCode">
          {[container.exit_code, container.out_of_memory && t('docker.outOfMemory')]
            .filter((each) => each !== false)
            .join(' · ')}
        </Fact>
      )}
      {container.error && <Fact label="docker.error">{container.error}</Fact>}
      {container.health && (
        <Fact label="docker.health">
          {container.health}
          {container.health_said && (
            <span className="block font-mono text-xs whitespace-pre-wrap text-muted">
              {container.health_said}
            </span>
          )}
        </Fact>
      )}
      <Fact label="docker.restarts">{format.number(container.restarts)}</Fact>
      <Fact label="docker.restartPolicy">{container.restart_policy || '—'}</Fact>
      <Fact label="machine.limits">{limits.join(' · ') || '—'}</Fact>
      <Fact label="docker.command">
        <span className="font-mono text-xs">{container.command.join(' ') || '—'}</span>
      </Fact>
      <Fact label="docker.user">{container.user || 'root'}</Fact>
      <Fact label="docker.workingDir">{container.working_dir || '/'}</Fact>
      <Fact label="docker.privileged">
        {t(container.privileged ? 'machine.yes' : 'machine.no')}
      </Fact>
    </Facts>
  );
}

function Networks({ container }: { container: Detail }) {
  return (
    <Facts>
      <Fact label="docker.networkMode">{container.network_mode || '—'}</Fact>
      <Fact label="docker.kind.networks">
        {container.networks.map((each) => (
          <span key={each.name} className="block">
            {each.name} <span className="font-mono text-xs text-muted">{each.address}</span>
          </span>
        ))}
      </Fact>
      <Fact label="docker.ports">
        {container.doors && container.doors.length > 0 && (
          <span className="block text-xs">
            <Doors doors={container.doors} />
          </span>
        )}
        {container.ports.length === 0 && '—'}
        {container.ports.map((each) => (
          <span key={each.inside} className="block font-mono text-xs">
            {[...each.outside, each.inside].join(' → ')}
          </span>
        ))}
      </Fact>
    </Facts>
  );
}

/** The names at once; the values, secrets among them, once the person has shown who they are. */
function Environment({ host, container }: { host: string; container: Detail }) {
  const { t } = useI18n();
  const opened = useMutation({ mutationFn: () => environmentOf(host, container.id), gcTime: 0 });
  const values = opened.data?.environment;
  return (
    <>
      {!values && container.environment.length > 0 && (
        <div>
          <button
            type="button"
            className={button}
            disabled={opened.isPending}
            onClick={() => opened.mutate()}
          >
            <FileText size={16} aria-hidden />
            {t('docker.showValues')}
          </button>
        </div>
      )}
      {opened.error && (
        <p className="text-sm whitespace-pre-wrap text-danger">{dockerError(opened.error, t)}</p>
      )}
      <Pairs rows={container.environment.map((name) => [name, values?.[name] ?? '•••'])} />
    </>
  );
}
