import { QueryClientProvider, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Circle, Pencil, Plus, Settings, Trash2 } from 'lucide-react';
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
  useMatch,
  useNavigate,
  useParams,
  useRoutes,
  useSearchParams,
} from 'react-router';
import { ChoiceList, useChoice, type RowAction } from '../choice';
import { ContainersView } from '../containers/all';
import { ContainerView } from '../containers/container';
import {
  failing,
  FailedContainers,
  GuestContainers,
  GuestCount,
  hostDot,
} from '../containers/guest';
import { hostHref, useEverywhere } from '../containers/data';
import { DockerHostView } from '../containers/host';
import { Cancel, ConfirmDialog, Labelled, Modal } from '../dialogs';
import { formatSize } from '../explorer';
import { Frame, PrimaryAction } from '../frame';
import { Headed, inline, inlineField } from '../headed';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { unsupported, useMachine } from '../machines/api';
import { StateDot } from '../machines/Line';
import { card } from '../machines/parts';
import { titled as capitalised } from '../machines/names';
import { MACHINE_PAGES, MACHINE_ROUTES } from '../machines/routes';
import { MachineSlots, type Slots } from '../machines/slots';
import { ContextMenuArea, MenuItem } from '../menu';
import { usePeople } from '../people';
import { useMenuPress } from '../press';
import { button, dangerButton, field, iconButton, primaryButton, sideRow } from '../styles';
import { CopyButton } from '../vault/parts';
import { useRemoved as useWatchesRemoved, watchError, type Server } from '../watches/data';
import { RenameDialog } from '../watches/form';
import { WatchView } from '../watches/page';
import { RemoveWatches } from '../watches/parts';
import { NewServer, ServerSide, ServerView, useServers } from '../watches/servers';
import { AlarmsView } from './alarms';
import { Cards, Congestion, described, raised, replacedBy } from './cards';
import {
  refusalText,
  useCloud,
  useCodeDeleted,
  useComputer,
  useComputers,
  useInstall,
  useOfficeTaskbar,
  useOrdered,
  usePersonAdded,
  usePersonRemoved,
  useRemoved,
  useSecretOpened,
  useSticks,
  useSummary,
  useTakenOver,
  useTitled,
  useWorkstation,
  type Answers,
  type App,
  type Computer,
  type Detail,
  type Listed,
  type Made,
  type People,
  type Person,
  type Secret,
  type Sent,
} from './data';
import { hostsOf, machinesOf, type Machine } from './order';
import { RemoteHelp } from './RemoteHelp';
import { MachineScope } from './scope';
import { SiteFirst, SiteSide, SiteView } from './sites';
import { TaskbarApps, workstation } from './taskbar';

const tab =
  'rounded px-3 py-1.5 text-sm hover:bg-hover aria-[current=page]:bg-selected aria-[current=page]:font-semibold aria-[current=page]:text-accent';

/** Infrastructure (C4): the computers the person manages, each with its machine's own pages run
 * through Ponistra and what Ponistra keeps of it. */
export function ComputersPage() {
  const { t } = useI18n();
  const listed = useComputers();
  const [adding, setAdding] = useState(false);
  const data = listed.data;
  return (
    <Frame
      title={t('computers.title')}
      folders={false}
      side={data && <Side listed={data} />}
      primary={
        data?.can_add && (
          <PrimaryAction icon={Plus} label={t('computers.add')} onClick={() => setAdding(true)} />
        )
      }
    >
      {listed.error && (
        <p role="alert" className="text-sm text-danger">
          {refusalText(listed.error, t)}
        </p>
      )}
      {data && (
        <Routes>
          <Route index element={<Cards listed={data} />} />
          <Route path="containers" element={<ContainersView />} />
          <Route path="containers/:location" element={<DockerHostView />} />
          <Route path="containers/:computer/:guest" element={<DockerHostView />} />
          <Route path="containers/:location/c/:name" element={<ContainerView />} />
          <Route path="containers/:computer/:guest/c/:name" element={<ContainerView />} />
          <Route
            path="taskbar"
            element={
              data.can_add ? <OfficeTaskbar listed={data} /> : <Navigate to="/computers" replace />
            }
          />
          <Route
            path="sites"
            element={data.can_add ? <SiteFirst /> : <Navigate to="/computers" replace />}
          />
          <Route
            path="sites/:site"
            element={data.can_add ? <SiteView /> : <Navigate to="/computers" replace />}
          />
          <Route path="alarms" element={<AlarmsView listed={data} />} />
          <Route
            path="watches/:id"
            element={data.can_add ? <WatchView /> : <Navigate to="/computers" replace />}
          />
          <Route
            path="servers/:id"
            element={data.can_add ? <ServerView /> : <Navigate to="/computers" replace />}
          />
          <Route path=":id/*" element={<Opened listed={data} />} />
        </Routes>
      )}
      {adding && <AddDialog onClose={() => setAdding(false)} />}
    </Frame>
  );
}

const heading = 'px-2 text-xs font-semibold uppercase';

function SideHeading({ children }: { children: ReactNode }) {
  return <h2 className={`${heading} text-muted`}>{children}</h2>;
}

/** A heading that opens a page of its own. */
function SideLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <h2 className="flex">
      <NavLink
        to={to}
        className={({ isActive }) =>
          `${heading} -my-1 flex flex-1 items-center gap-2 rounded py-1 hover:bg-hover ${isActive ? 'text-accent' : 'text-muted'}`
        }
      >
        {children}
      </NavLink>
    </h2>
  );
}

function Side({ listed }: { listed: Listed }) {
  const { t, formatDate, formatNumber } = useI18n();
  const deleted = useCodeDeleted();
  const taken = useTakenOver();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const linked = listed.computers.some((computer) => computer.connected);
  const summaries = useSummary(linked);
  const servers = useServers();
  const machines = machinesOf(listed, servers.data);
  const hosts = hostsOf(listed, useEverywhere().data?.hosts);
  const choice = useChoice(machines.map((each) => each.id));
  const [removing, setRemoving] = useState<Computer[] | null>(null);
  const [renaming, setRenaming] = useState<Machine | null>(null);
  const [unwatching, setUnwatching] = useState<Server[] | null>(null);
  const removed = useRemoved();
  const unwatched = useWatchesRemoved();
  const ordered = useOrdered();
  const groupName = (group: string) =>
    t(group === 'servers' ? 'computers.servers' : 'computers.workstations');
  // A recovery key is shown before its computer goes, its only copy, one computer at a time.
  const removable = (on: Computer[]) =>
    on.length === 1 || on.every((computer) => !computer.recovery_key_at);
  const remove = (on: Machine[]): (() => void) | null => {
    const computers = on.flatMap((each) => each.computer ?? []);
    const watched = on.flatMap((each) => each.server ?? []);
    if (computers.length > 0 && watched.length > 0) return null;
    if (watched.length > 0) return unwatched.isPending ? null : () => setUnwatching(watched);
    return removed.isPending || !removable(computers) ? null : () => setRemoving(computers);
  };
  const actionsOf = (on: Machine[]): RowAction[] => {
    const one = on.length === 1 ? on[0] : null;
    const removal = remove(on);
    return [
      {
        icon: Pencil,
        label: t('computers.rename'),
        disabled: !one || one.computer?.connected === false,
        onSelect: () => setRenaming(one),
      },
      ...(on.some((each) => each.server)
        ? []
        : [
            {
              icon: Settings,
              label: t('machine.page.system'),
              disabled: !one,
              onSelect: () => void navigate(`/computers/${one!.id}/system`),
            },
          ]),
      {
        icon: Trash2,
        label: t('computers.remove.button'),
        disabled: !removal,
        onSelect: () => removal?.(),
      },
    ];
  };
  const failure = removed.error ?? ordered.error;
  return (
    <nav aria-label={t('computers.title')} className="flex flex-col gap-4">
      {renaming?.computer && (
        <TitleDialog computer={renaming.computer} onClose={() => setRenaming(null)} />
      )}
      {renaming?.server && (
        <RenameDialog watch={renaming.server} onClose={() => setRenaming(null)} />
      )}
      {unwatching && (
        <RemoveWatches
          watches={unwatching}
          onClose={() => setUnwatching(null)}
          onConfirm={() =>
            unwatched.mutate(
              unwatching.map((each) => each.id),
              {
                onSuccess: () => {
                  choice.choose([]);
                  if (unwatching.some((each) => pathname === `/computers/servers/${each.id}`))
                    void navigate('/computers', { replace: true });
                },
              },
            )
          }
        />
      )}
      {removing?.length === 1 && (
        <RemoveDialog
          computer={removing[0]}
          onClose={() => setRemoving(null)}
          onRemoved={() => choice.choose([])}
        />
      )}
      {removing && removing.length > 1 && (
        <ConfirmDialog
          heading={t('computers.remove')}
          confirmLabel={t('computers.remove.button')}
          onClose={() => setRemoving(null)}
          onConfirm={() =>
            void Promise.all(removing.map((computer) => removed.mutateAsync(computer.id))).then(
              () => choice.choose([]),
            )
          }
        >
          {`${t('explorer.selected')}: ${formatNumber(removing.length)}. ${t('computers.remove.many')}`}
        </ConfirmDialog>
      )}
      {failure && (
        <p role="alert" className="px-2 text-sm text-danger">
          {refusalText(failure, t)}
        </p>
      )}
      {unwatched.error && (
        <p role="alert" className="px-2 text-sm text-danger">
          {watchError(unwatched.error, t)}
        </p>
      )}
      {machines.length > 0 && (
        <ChoiceList
          items={machines}
          idOf={(machine) => machine.id}
          choice={choice}
          label={t('computers.title')}
          groupOf={(machine) => machine.group}
          groupLabel={groupName}
          heading={(group) => (
            <>
              <SideHeading>{groupName(group)}</SideHeading>
              {group === 'workstations' && listed.can_add && (
                <NavLink to="/computers/taskbar" className={sideRow}>
                  {t('computers.taskbar.office')}
                </NavLink>
              )}
            </>
          )}
          className="gap-0.5"
          rowClass="rounded"
          actions={actionsOf}
          onRemove={(chosen) => remove(chosen)?.()}
          onOrder={(ids) => ordered.mutate(ids)}
        >
          {({ computer, server }, { opener }) =>
            server ? (
              <ServerSide server={server} opener={opener} />
            ) : (
              <NavLink {...opener} to={`/computers/${computer.id}`} className={`${sideRow} flex-1`}>
                <Circle
                  size={8}
                  aria-label={t(computer.connected ? 'computers.connected' : 'computers.offline')}
                  className={`shrink-0 ${computer.connected ? 'fill-accent text-accent' : 'text-muted'}`}
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex items-center gap-2">
                    <span className="flex-1 truncate">{computer.title}</span>
                    {computer.connected && (
                      <Congestion causes={summaries.data?.[computer.id]?.causes} />
                    )}
                    {raised(computer).length > 0 && (
                      <span className="text-xs text-danger">{raised(computer).length}</span>
                    )}
                  </span>
                  <span className="truncate text-xs font-normal text-muted">
                    {described(computer, t)}
                  </span>
                </span>
              </NavLink>
            )
          }
        </ChoiceList>
      )}
      <section aria-label={t('docker.kind.containers')} className="flex flex-col gap-1">
        <SideLink to="/computers/containers">
          {t('docker.kind.containers')}
          {hosts.some(failing) && <StateDot state="bad" />}
        </SideLink>
        {hosts.length > 0 && pathname.startsWith('/computers/containers') && (
          <ChoiceList
            items={hosts}
            idOf={(host) => host.host}
            label={t('docker.kind.containers')}
            className="gap-0.5"
            rowClass="rounded"
            onOrder={(ids) => ordered.mutate(ids)}
          >
            {(host, { opener }) => (
              <NavLink {...opener} to={hostHref(host.host)} className={`${sideRow} flex-1`}>
                <StateDot state={hostDot(host)} />
                <span className="truncate">{host.name}</span>
              </NavLink>
            )}
          </ChoiceList>
        )}
      </section>
      <SideLink to="/computers/alarms">{t('computers.alarms')}</SideLink>
      {listed.can_add && (
        <SiteSide heading={<SideLink to="/computers/sites">{t('sites.title')}</SideLink>} />
      )}
      {listed.codes.length > 0 && (
        <section aria-label={t('computers.codes')} className="flex flex-col gap-0.5">
          <SideHeading>{t('computers.codes')}</SideHeading>
          {listed.codes.map((code) => (
            <div key={code.id} className="flex items-center gap-2 px-2 py-1 text-sm">
              <span className="flex-1 truncate font-mono">…{code.hint}</span>
              <span className="text-xs text-muted">{formatDate(code.expires_at)}</span>
              <button
                type="button"
                className={iconButton}
                aria-label={t('computers.code.delete')}
                title={t('computers.code.delete')}
                onClick={() => deleted.mutate(code.id)}
              >
                <Trash2 size={14} aria-hidden />
              </button>
            </div>
          ))}
        </section>
      )}
      {listed.orphaned.length > 0 && (
        <section aria-label={t('computers.orphaned')} className="flex flex-col gap-0.5">
          <SideHeading>{t('computers.orphaned')}</SideHeading>
          {listed.orphaned.map((computer) => (
            <div key={computer.id} className="flex items-center gap-2 px-2 py-1 text-sm">
              <span className="flex-1 truncate">{computer.title}</span>
              <button
                type="button"
                className={button}
                disabled={taken.isPending}
                onClick={() =>
                  taken.mutate(computer.id, {
                    onSuccess: () => navigate(`/computers/${computer.id}/system`),
                  })
                }
              >
                {t('computers.takeOver')}
              </button>
            </div>
          ))}
          {taken.error && (
            <p role="alert" className="px-2 text-sm text-danger">
              {refusalText(taken.error, t)}
            </p>
          )}
        </section>
      )}
    </nav>
  );
}

function OfficeTaskbar({ listed }: { listed: Listed }) {
  const { t } = useI18n();
  const saved = useOfficeTaskbar();
  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <Headed heading={t('computers.taskbar.office')}>
        <TaskbarApps
          apps={listed.taskbar}
          change={(apps) => saved.mutate(apps)}
          pending={saved.isPending}
          computers={listed.computers}
        />
        <SendResult sent={saved.data} error={saved.error} />
      </Headed>
    </div>
  );
}

/** A save the machines did not all take: those linked that refused it, by name. */
function SendResult({ sent, error }: { sent: Sent | undefined; error: Error | null }) {
  const { t } = useI18n();
  if (error) {
    return (
      <p role="alert" className="text-sm text-danger">
        {refusalText(error, t)}
      </p>
    );
  }
  if (!sent?.unsent.length) return null;
  return (
    <p role="alert" className="text-sm text-danger">
      {t('computers.taskbar.unsent')} {sent.unsent.join(', ')}
    </p>
  );
}

function Opened({ listed }: { listed: Listed }) {
  const { id } = useParams();
  return <ComputerView key={id} id={id!} listed={listed} />;
}

function ComputerView({ id, listed }: { id: string; listed: Listed }) {
  const { t } = useI18n();
  const app = useQueryClient();
  const detail = useComputer(id);
  if (detail.error) {
    return (
      <p role="alert" className="text-sm text-danger">
        {refusalText(detail.error, t)}
      </p>
    );
  }
  if (!detail.data) return <p className="text-sm text-muted">{t('computers.loading')}</p>;
  return (
    <MachineScope id={id}>
      <Pages app={app} detail={detail.data} listed={listed} />
    </MachineScope>
  );
}

function Pages({ app, detail, listed }: { app: QueryClient; detail: Detail; listed: Listed }) {
  const { t, formatDate } = useI18n();
  const base = useMachine().data?.os.variant === 'base';
  const pages = useRoutes(MACHINE_ROUTES);
  const [renaming, setRenaming] = useState(false);
  const press = useMenuPress();
  const docker = useEverywhere(detail.id, app).data?.hosts;
  const [search] = useSearchParams();
  const backups = useMatch('/computers/:id/backups') !== null;
  const cloud = useCloud(detail.id, backups, search.get('refused'), t);
  const slots = useMemo<Slots>(
    () => ({
      guestCount: (guest) => (
        <QueryClientProvider client={app}>
          <GuestCount computer={detail.id} guest={guest.name} />
        </QueryClientProvider>
      ),
      guestContainers: (guest) => {
        const host = docker?.find((each) => each.guest === guest.name);
        return (
          host && (
            <QueryClientProvider client={app}>
              <GuestContainers host={host} />
            </QueryClientProvider>
          )
        );
      },
      failedContainers: (
        <QueryClientProvider client={app}>
          <FailedContainers computer={detail.id} />
        </QueryClientProvider>
      ),
      restart: <Alone id={detail.id} />,
      access: <Access detail={detail} listed={listed} />,
      removal: (
        <div className={card}>
          <Removal detail={detail} />
        </div>
      ),
    }),
    [app, detail, listed, docker],
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <ContextMenuArea
          items={
            <MenuItem
              icon={Pencil}
              label={t('computers.rename')}
              disabled={!detail.connected}
              onSelect={() => setRenaming(true)}
            />
          }
        >
          <h1 {...press} className="text-lg font-semibold select-none [-webkit-touch-callout:none]">
            {detail.title}
          </h1>
        </ContextMenuArea>
        {renaming && <TitleDialog computer={detail} onClose={() => setRenaming(false)} />}
        <span className={`text-sm ${detail.connected ? 'text-accent' : 'text-muted'}`}>
          {detail.connected
            ? t('computers.connected')
            : detail.seen_at
              ? `${t('computers.offline')} · ${t('computers.seen')} ${formatDate(detail.seen_at)}`
              : t('computers.offline')}
        </span>
        {detail.replaced_by && (
          <span className="text-sm text-danger">{replacedBy(detail.replaced_by, t)}</span>
        )}
      </div>
      <nav
        aria-label={t('machine.pages')}
        className="flex flex-wrap gap-1 border-b border-line pb-2"
      >
        {/* Absolute: under the `:id/*` splat a relative link resolves against the open tab. */}
        {MACHINE_PAGES.filter((page) => !page.base || base).map((page) => (
          <NavLink
            key={page.path}
            to={`/computers/${detail.id}${page.path && `/${page.path}`}`}
            end={page.path === ''}
            className={tab}
          >
            {t(page.label)}
          </NavLink>
        ))}
      </nav>
      <MachineSlots value={{ ...slots, cloud }}>{pages}</MachineSlots>
    </div>
  );
}

/** Why a restart of this server takes Ponistra down with it, when it would. */
function Alone({ id }: { id: string }) {
  const { t } = useI18n();
  const alone = useSummary(true).data?.[id]?.alone;
  if (!alone) return null;
  return (
    <p role="alert" className="mt-2 text-danger">
      {t('computers.restart.alone')} {t(`health.standby.problem.${alone}`)}
    </p>
  );
}

/** Who manages the machine, what a workstation is set to, and the keys Ponistra keeps. */
function Access({ detail, listed }: { detail: Detail; listed: Listed }) {
  return (
    <>
      {workstation(detail) && (
        <div className={card}>
          <RemoteHelp detail={detail} />
        </div>
      )}
      <div className={card}>
        <PeopleList detail={detail} people="managers" />
      </div>
      {workstation(detail) && (
        <div className={card}>
          <Workstation detail={detail} listed={listed} />
        </div>
      )}
      <div className={card}>
        <Secrets detail={detail} />
      </div>
    </>
  );
}

const PEOPLE: Record<
  People,
  { heading: MessageKey; add: MessageKey; remove: MessageKey; keepsOne: boolean }
> = {
  managers: {
    heading: 'computers.managers',
    add: 'computers.manager.add',
    remove: 'computers.manager.remove',
    keepsOne: true,
  },
  persons: {
    heading: 'computers.persons',
    add: 'computers.person.add',
    remove: 'computers.person.remove',
    keepsOne: false,
  },
};

function PeopleList({ detail, people }: { detail: Detail; people: People }) {
  const { t } = useI18n();
  const everyone = usePeople();
  const added = usePersonAdded(detail.id, people);
  const removed = usePersonRemoved(detail.id, people);
  const [chosen, setChosen] = useState('');
  const listed: Person[] = detail[people];
  const words = PEOPLE[people];
  const others = (everyone.data?.users ?? []).filter(
    (person) => !listed.some((each) => each.id === person.id),
  );
  const failed = added.error ?? removed.error;
  const add = (event: FormEvent) => {
    event.preventDefault();
    if (chosen) added.mutate(Number(chosen), { onSuccess: () => setChosen('') });
  };
  return (
    <Headed heading={t(words.heading)}>
      <ul className="flex flex-col gap-1 text-sm">
        {listed.map((person) => (
          <li key={person.id} className="flex items-center gap-2">
            <span className="flex-1 truncate">
              {person.name} <span className="text-muted">{person.email}</span>
            </span>
            <button
              type="button"
              className={iconButton}
              aria-label={`${t(words.remove)}: ${person.name}`}
              title={t(words.remove)}
              disabled={(words.keepsOne && listed.length === 1) || removed.isPending}
              onClick={() => removed.mutate(person.id)}
            >
              <Trash2 size={14} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className={inline}>
        <div className={inlineField}>
          <Labelled label={t(words.add)}>
            {(labelled) => (
              <select
                id={labelled}
                value={chosen}
                onChange={(event) => setChosen(event.target.value)}
                className={field}
              >
                <option value="" />
                {others.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
              </select>
            )}
          </Labelled>
        </div>
        <button type="submit" className={button} disabled={!chosen || added.isPending}>
          {t('computers.manager.addButton')}
        </button>
      </form>
      {failed && (
        <p role="alert" className="text-sm text-danger">
          {refusalText(failed, t)}
        </p>
      )}
    </Headed>
  );
}

function Workstation({ detail, listed }: { detail: Detail; listed: Listed }) {
  const { t } = useI18n();
  const changed = useWorkstation(detail.id);
  const own = detail.taskbar;
  const taskbar = (apps: App[] | null) => changed.mutate({ taskbar: apps });
  return (
    <>
      <PeopleList detail={detail} people="persons" />
      <Headed
        heading={t('computers.taskbar')}
        action={
          <button
            type="button"
            className={button}
            disabled={changed.isPending}
            onClick={() => taskbar(own ? null : listed.taskbar)}
          >
            {t(own ? 'computers.taskbar.followOffice' : 'computers.taskbar.own')}
          </button>
        }
      >
        {own ? (
          <TaskbarApps
            apps={own}
            change={taskbar}
            pending={changed.isPending}
            computers={listed.computers}
          />
        ) : (
          <>
            <p className="text-sm text-muted">{t('computers.taskbar.following')}</p>
            <ol className="flex flex-col gap-1 text-sm">
              {listed.taskbar.map((app) => (
                <li key={app.id}>
                  {app.name} <span className="text-muted">{app.target}</span>
                </li>
              ))}
            </ol>
          </>
        )}
      </Headed>
      <SendResult sent={changed.data} error={changed.error} />
    </>
  );
}

const SECRETS: { secret: Secret; at: 'recovery_key_at' | 'backup_password_at' }[] = [
  { secret: 'recovery_key', at: 'recovery_key_at' },
  { secret: 'backup_password', at: 'backup_password_at' },
];

function Secrets({ detail }: { detail: Detail }) {
  const { t, formatDate } = useI18n();
  return (
    <>
      {SECRETS.map(({ secret, at }) => (
        <SecretPart key={secret} detail={detail} secret={secret} at={detail[at]} />
      ))}
      {detail.openings.length > 0 && (
        <Headed heading={t('computers.openings')}>
          <ul className="flex flex-col gap-1 text-sm">
            {detail.openings.map((opening) => (
              <li key={`${opening.secret}-${opening.at}`} className="flex flex-wrap gap-x-2">
                <span>{t(`computers.secret.${opening.secret}` as MessageKey)}</span>
                <span className="text-muted">{opening.by?.name ?? t('computers.someone')}</span>
                <span className="text-muted">{formatDate(opening.at)}</span>
                {opening.address && <span className="text-muted">{opening.address}</span>}
              </li>
            ))}
          </ul>
        </Headed>
      )}
    </>
  );
}

function SecretPart({ detail, secret, at }: { detail: Detail; secret: Secret; at: string | null }) {
  const { t, formatDate } = useI18n();
  const opened = useSecretOpened(detail.id);
  return (
    <Headed
      heading={t(`computers.secret.${secret}` as MessageKey)}
      action={
        at &&
        !opened.data && (
          <button
            type="button"
            className={button}
            disabled={opened.isPending}
            onClick={() => opened.mutate(secret)}
          >
            {t('computers.secret.show')}
          </button>
        )
      }
    >
      <p className="text-sm text-muted">
        {at ? `${t('computers.secret.kept')} ${formatDate(at)}` : t('computers.secret.none')}
      </p>
      {at && secret === 'recovery_key' && detail.recovery_key_disk && (
        <p className="text-sm text-muted">
          {t('computers.secret.disk')} <span className="font-mono">{detail.recovery_key_disk}</span>
        </p>
      )}
      {opened.data && <SecretValue secret={secret} value={opened.data.value} />}
      {opened.error && (
        <p role="alert" className="text-sm text-danger">
          {refusalText(opened.error, t)}
        </p>
      )}
    </Headed>
  );
}

/** The key is typed on the machine's screen, so it is shown in groups of four, large; it is copied
 * as the machine gave it. */
function SecretValue({ secret, value }: { secret: Secret; value: string }) {
  const { t } = useI18n();
  const groups =
    secret === 'recovery_key' ? (value.replace(/[\s-]/g, '').match(/.{1,4}/g) ?? []) : [value];
  return (
    <span className="flex items-start gap-2 rounded border border-line bg-panel p-3">
      <output className="flex flex-1 flex-wrap gap-x-3 gap-y-1 font-mono text-xl break-all select-all">
        {groups.map((group, index) => (
          <span key={index}>{group}</span>
        ))}
      </output>
      <CopyButton text={value} label={t('computers.secret.copy')} />
    </span>
  );
}

/** The computer's name for people; left empty, it goes by its hostname again. */
function TitleDialog({ computer, onClose }: { computer: Computer; onClose: () => void }) {
  const { t } = useI18n();
  const given = computer.facts.machine?.title ?? '';
  const [title, setTitle] = useState(given);
  const titled = useTitled(computer.id, t);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    titled.mutate(title.trim(), { onSuccess: onClose });
  };
  return (
    <Modal heading={t('computers.rename')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Labelled label={t('tree.name')}>
          {(id) => (
            <input
              id={id}
              value={title}
              placeholder={capitalised(computer.name)}
              maxLength={100}
              autoFocus
              autoComplete="off"
              onChange={(event) => setTitle(event.target.value)}
              onFocus={(event) => event.currentTarget.select()}
              className={field}
            />
          )}
        </Labelled>
        {titled.error && (
          <p role="alert" className="text-sm text-danger">
            {unsupported(titled.error) ? t('machine.unsupported') : titled.error.message}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Cancel />
          <button
            type="submit"
            className={primaryButton}
            disabled={titled.isPending || title.trim() === given}
          >
            {t('computers.rename')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Removal({ detail }: { detail: Detail }) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  return (
    <Headed
      heading={t('computers.remove')}
      action={
        <button type="button" className={dangerButton} onClick={() => setAsking(true)}>
          {t('computers.remove.button')}
        </button>
      }
    >
      {asking && <RemoveDialog computer={detail} onClose={() => setAsking(false)} />}
    </Headed>
  );
}

/** Removing one computer, offering its recovery key first where Ponistra keeps the only copy. */
function RemoveDialog({
  computer,
  onClose,
  onRemoved,
}: {
  computer: Computer;
  onClose: () => void;
  onRemoved?: () => void;
}) {
  const { t } = useI18n();
  const removed = useRemoved();
  const opened = useSecretOpened(computer.id);
  return (
    <ConfirmDialog
      heading={t('computers.remove')}
      confirmLabel={t('computers.remove.button')}
      onClose={onClose}
      onConfirm={() => removed.mutate(computer.id, { onSuccess: onRemoved })}
    >
      {t('computers.remove.text').replace('{name}', computer.title)}
      {computer.recovery_key_at && (
        <span className="mt-3 flex flex-col gap-2">
          <span>{t('computers.remove.onlyCopy')}</span>
          {opened.data ? (
            <SecretValue secret="recovery_key" value={opened.data.value} />
          ) : (
            <span>
              <button
                type="button"
                className={button}
                disabled={opened.isPending}
                onClick={() => opened.mutate('recovery_key')}
              >
                {t('computers.remove.openKey')}
              </button>
            </span>
          )}
          {opened.error && (
            <span role="alert" className="text-danger">
              {refusalText(opened.error, t)}
            </span>
          )}
        </span>
      )}
      {removed.error && (
        <span role="alert" className="mt-3 block text-danger">
          {refusalText(removed.error, t)}
        </span>
      )}
    </ConfirmDialog>
  );
}

type Network = 'dhcp' | 'static';

function AddDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [made, setMade] = useState<Made | null>(null);
  const [system, setSystem] = useState<'os' | 'other'>('os');
  return (
    <Modal heading={t('computers.add')} wide onClose={onClose}>
      {!made && (
        <Choice
          label={t('watches.machine')}
          value={system}
          change={setSystem}
          options={[
            ['os', 'watches.machine.os'],
            ['other', 'watches.machine.other'],
          ]}
        />
      )}
      {made ? (
        <Ready made={made} onClose={onClose} />
      ) : system === 'os' ? (
        <Asked made={setMade} onClose={onClose} />
      ) : (
        <NewServer onClose={onClose} />
      )}
    </Modal>
  );
}

function Asked({ made, onClose }: { made: (made: Made) => void; onClose: () => void }) {
  const { t, language } = useI18n();
  const install = useInstall();
  const [answers, setAnswers] = useState<Answers>({
    language,
    keyboard: '',
    role: 'workstation',
    hostname: '',
    network: '',
    wifi: '',
    wifi_password: '',
    ssh_key: [],
    password: '',
    erase: false,
  });
  const [network, setNetwork] = useState<Network>('dhcp');
  const [keys, setKeys] = useState('');
  const [again, setAgain] = useState('');
  const set = <K extends keyof Answers>(key: K, value: Answers[K]) =>
    setAnswers((before) => ({ ...before, [key]: value }));
  const differ = answers.password !== again;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (differ) return;
    const workstation = answers.role === 'workstation';
    install.mutate(
      {
        ...answers,
        hostname: answers.hostname.trim() || 'auto',
        network: network === 'dhcp' ? 'dhcp' : answers.network,
        wifi: workstation ? answers.wifi : '',
        wifi_password: workstation ? answers.wifi_password : '',
        ssh_key: answers.role === 'server' ? keys.split('\n') : [],
      },
      { onSuccess: made },
    );
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Choice
          label={t('computers.install.role')}
          value={answers.role}
          change={(value) => set('role', value)}
          options={[
            ['workstation', 'computers.install.role.workstation'],
            ['server', 'computers.install.role.server'],
          ]}
        />
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">{t('computers.install.hostname')}</span>
          <input
            value={answers.hostname}
            onChange={(event) => set('hostname', event.target.value)}
            placeholder={t('computers.install.hostname.auto')}
            pattern="[A-Za-z0-9]([A-Za-z0-9\-]{0,61}[A-Za-z0-9])?"
            className={field}
          />
        </label>
        <Choice
          label={t('computers.install.language')}
          value={answers.language}
          change={(value) => set('language', value)}
          options={[
            ['hr', 'computers.install.language.hr'],
            ['en', 'computers.install.language.en'],
          ]}
        />
        <Choice
          label={t('computers.install.keyboard')}
          value={answers.keyboard}
          change={(value) => set('keyboard', value)}
          options={[
            ['', 'computers.install.keyboard.language'],
            ['hr', 'computers.install.keyboard.hr'],
            ['us', 'computers.install.keyboard.us'],
          ]}
        />
        <Choice
          label={t('computers.install.network')}
          value={network}
          change={setNetwork}
          options={[
            ['dhcp', 'computers.install.network.dhcp'],
            ['static', 'computers.install.network.static'],
          ]}
        />
        {network === 'static' && (
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">{t('computers.install.address')}</span>
            <input
              value={answers.network}
              onChange={(event) => set('network', event.target.value)}
              placeholder="192.0.2.20/24 gateway 192.0.2.1 dns 1.1.1.1"
              required
              className={field}
            />
          </label>
        )}
        {answers.role === 'workstation' && (
          <>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">{t('computers.install.wifi')}</span>
              <input
                value={answers.wifi}
                onChange={(event) => set('wifi', event.target.value)}
                maxLength={32}
                className={field}
              />
            </label>
            {answers.wifi && (
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-muted">{t('computers.install.wifiPassword')}</span>
                <input
                  type="password"
                  value={answers.wifi_password}
                  onChange={(event) => set('wifi_password', event.target.value)}
                  minLength={8}
                  maxLength={64}
                  required
                  autoComplete="off"
                  className={field}
                />
              </label>
            )}
          </>
        )}
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">{t('computers.install.password')}</span>
          <input
            type="password"
            value={answers.password}
            onChange={(event) => set('password', event.target.value)}
            minLength={8}
            maxLength={128}
            required
            autoComplete="new-password"
            className={field}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">{t('computers.install.passwordAgain')}</span>
          <input
            type="password"
            value={again}
            onChange={(event) => setAgain(event.target.value)}
            required
            autoComplete="new-password"
            aria-invalid={differ && again !== ''}
            className={field}
          />
        </label>
      </div>
      {answers.role === 'server' && (
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">{t('computers.install.sshKey')}</span>
          <textarea
            value={keys}
            onChange={(event) => setKeys(event.target.value)}
            rows={3}
            placeholder="ssh-ed25519 AAAA… / https://github.com/…keys"
            className={`${field} font-mono`}
          />
        </label>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={answers.erase}
          onChange={(event) => set('erase', event.target.checked)}
        />
        {t('computers.install.erase')}
      </label>
      {differ && again !== '' && (
        <p role="alert" className="text-sm text-danger">
          {t('computers.install.passwordDiffers')}
        </p>
      )}
      {install.error && (
        <p role="alert" className="text-sm text-danger">
          {refusalText(install.error, t)}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className={button} onClick={onClose}>
          {t('tree.cancel')}
        </button>
        <button type="submit" className={primaryButton} disabled={install.isPending || differ}>
          {t('computers.install.make')}
        </button>
      </div>
    </form>
  );
}

function Choice<T extends string>({
  label,
  value,
  change,
  options,
}: {
  label: string;
  value: T;
  change: (value: T) => void;
  options: [T, MessageKey][];
}) {
  const { t } = useI18n();
  return (
    <Labelled label={label}>
      {(labelled) => (
        <select
          id={labelled}
          value={value}
          onChange={(event) => change(event.target.value as T)}
          className={field}
        >
          {options.map(([option, word]) => (
            <option key={option} value={option}>
              {t(word)}
            </option>
          ))}
        </select>
      )}
    </Labelled>
  );
}

function saved(conf: string) {
  const address = URL.createObjectURL(new Blob([conf], { type: 'text/plain' }));
  const link = document.createElement('a');
  link.href = address;
  link.download = 'install.conf';
  link.click();
  URL.revokeObjectURL(address);
}

function Ready({ made, onClose }: { made: Made; onClose: () => void }) {
  const { t, formatDate, formatAmount } = useI18n();
  const sticks = useSticks(true);
  return (
    <div className="flex flex-col gap-4 text-sm">
      <div className="flex flex-col gap-1">
        <span className="text-muted">{t('computers.code')}</span>
        <output className="font-mono text-lg tracking-wider select-all">{made.code}</output>
        <span className="text-muted">
          {t('computers.code.expires')} {formatDate(made.expires_at)}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={primaryButton} onClick={() => saved(made.conf)}>
          {t('computers.install.download')}
        </button>
        <span className="text-muted">{t('computers.install.onStick')}</span>
      </div>
      {sticks.data && (
        <Headed heading={`${t('computers.sticks')} ${sticks.data.version}`}>
          <ul className="flex flex-col gap-1">
            {(['network', 'full'] as const).map((kind) => (
              <li key={kind} className="flex flex-wrap gap-x-2">
                <a href={sticks.data[kind].url} className="text-link hover:underline">
                  {t(`computers.stick.${kind}` as MessageKey)}
                </a>
                <span className="text-muted">
                  {formatSize(sticks.data[kind].size, formatAmount)}
                </span>
              </li>
            ))}
          </ul>
        </Headed>
      )}
      {sticks.error && (
        <p role="alert" className="text-danger">
          {refusalText(sticks.error, t)}
        </p>
      )}
      <div className="flex justify-end">
        <button type="button" className={button} onClick={onClose}>
          {t('computers.close')}
        </button>
      </div>
    </div>
  );
}
