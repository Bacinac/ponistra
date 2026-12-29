import { QueryClientProvider, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Copy, Download, Pencil, Plus, Settings, Trash2, UserPlus } from 'lucide-react';
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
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
import { ChoiceList, type RowAction } from '../choice';
import { useChoice } from '../choosing';
import { ContainersView } from '../containers/all';
import { ContainerView } from '../containers/container';
import { FailedContainers, GuestContainers, GuestCount } from '../containers/guest';
import { pageOf, useEverywhere, failing, useHostSaid } from '../containers/data';
import { DockerHostView } from '../containers/host';
import { ConfirmDialog, Modal, Picker } from '../dialogs';
import { formatSize } from '../explorer';
import { Frame, PrimaryAction } from '../frame';
import { Headed, inline } from '../headed';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { Placed } from '../machines/Alerts';
import { useMachine } from '../machines/api';
import { card, Fact, Facts } from '../machines/parts';
import { Rename } from '../machines/Rename';
import { MACHINE_PAGES, MACHINE_ROUTES } from '../machines/routes';
import { AddressFields } from '../machines/Network';
import { drafted, type AddressDraft } from '../machines/drafts';
import { MachineSlots, type Slots } from '../machines/slots';
import { ActionsMenu, ContextMenuArea, MenuItem, MenuSeparator } from '../menu';
import { PageHead } from '../pageHead';
import { usePeople } from '../people';
import { useMenuPress } from '../press';
import { Button, IconButton, Input, Status, TabLinks, TextArea, TextLink } from '../controls';
import { useFilePicker } from '../upload';
import { inventory, useProbe, useInventory, useRemoteInstaller, type Inventory } from './inventory';
import { sideRow, TOUCH } from '../styles';
import { CopyButton } from '../vault/parts';
import {
  useRemoved as useWatchesRemoved,
  watchError,
  type Server,
  useServers,
} from '../watches/data';
import { RenameDialog } from '../watches/form';
import { WatchView } from '../watches/page';
import { RemoveWatches } from '../watches/parts';
import { NewServer, ServerSide, ServerView } from '../watches/servers';
import { AlarmsView } from './alarms';
import { Cards, Congestion, Testing } from './cards';
import {
  refusalText,
  useCarriers,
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
  useQuiet,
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
  workstation,
} from './data';
import { described, useComputerSaid, useComputerFaults } from './said';
import { hostsOf, machinesOf, type Machine } from './order';
import { RemoteHelp } from './RemoteHelp';
import { MachineScope } from './scope';
import { Drafts, ProposeRouter, SiteFirst, SiteSide, SiteView } from './sites';
import { TaskbarApps } from './taskbar';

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
            path="sites/drafts"
            element={data.can_add ? <Drafts /> : <Navigate to="/computers" replace />}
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
            path="servers/:id/*"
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
          `${heading} ${TOUCH} flex flex-1 items-center gap-2 rounded hover:bg-hover ${isActive ? 'text-accent' : 'text-muted'}`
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
  const press = useMenuPress();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const linked = listed.computers.some((computer) => computer.connected);
  const summaries = useSummary(linked);
  const stateOf = useComputerSaid();
  const faultsOf = useComputerFaults();
  const hostSaid = useHostSaid();
  const servers = useServers();
  const machines = machinesOf(listed, servers.data);
  const hosts = hostsOf(listed, useEverywhere().data?.hosts);
  // A guest's row leads to its page, where the list stays open while its containers are looked at.
  const amongContainers =
    pathname.startsWith('/computers/containers') ||
    hosts.some((host) => `${pathname}/`.startsWith(`${pageOf(host.host)}/`));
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
                <Status {...stateOf(computer)} size={14} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex items-center gap-2">
                    <span className="flex-1 truncate">{computer.title}</span>
                    <Testing computer={computer} />
                    {computer.connected && (
                      <Congestion causes={summaries.data?.[computer.id]?.causes} />
                    )}
                    <FaultNumber
                      faults={faultsOf(
                        computer,
                        computer.connected ? summaries.data?.[computer.id] : undefined,
                        hosts.filter((host) => host.computer === computer.id),
                      )}
                    />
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
          {hosts.some(failing) && <Status state="critical" label={t('docker.failed')} size={14} />}
        </SideLink>
        {hosts.length > 0 && amongContainers && (
          <ChoiceList
            items={hosts}
            idOf={(host) => host.host}
            label={t('docker.kind.containers')}
            className="gap-0.5"
            rowClass="rounded"
            onOrder={(ids) => ordered.mutate(ids)}
          >
            {(host, { opener }) => (
              <NavLink {...opener} to={pageOf(host.host)} className={`${sideRow} flex-1`}>
                <Status {...hostSaid(host)} size={14} />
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
            <ContextMenuArea
              key={code.id}
              items={
                <MenuItem
                  icon={Trash2}
                  label={t('computers.code.delete')}
                  disabled={deleted.isPending}
                  onSelect={() => deleted.mutate(code.id)}
                />
              }
            >
              <div {...press} tabIndex={0} className={`${sideRow} select-none`}>
                <span className="flex-1 truncate font-mono">…{code.hint}</span>
                <span className="text-xs text-muted">{formatDate(code.expires_at)}</span>
              </div>
            </ContextMenuArea>
          ))}
          {deleted.error && (
            <p role="alert" className="px-2 text-sm text-danger">
              {refusalText(deleted.error, t)}
            </p>
          )}
        </section>
      )}
      {listed.orphaned.length > 0 && (
        <section aria-label={t('computers.orphaned')} className="flex flex-col gap-0.5">
          <SideHeading>{t('computers.orphaned')}</SideHeading>
          {listed.orphaned.map((computer) => (
            <ContextMenuArea
              key={computer.id}
              items={
                <MenuItem
                  icon={UserPlus}
                  label={t('computers.takeOver')}
                  disabled={taken.isPending}
                  onSelect={() =>
                    taken.mutate(computer.id, {
                      onSuccess: () => navigate(`/computers/${computer.id}/system`),
                    })
                  }
                />
              }
            >
              <div {...press} tabIndex={0} className={`${sideRow} select-none`}>
                <span className="flex-1 truncate">{computer.title}</span>
              </div>
            </ContextMenuArea>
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
    <div className="flex max-w-2xl flex-col gap-3">
      <PageHead title={t('computers.taskbar.office')} />
      <TaskbarApps
        apps={listed.taskbar}
        change={(apps) => saved.mutate(apps)}
        pending={saved.isPending}
        computers={listed.computers}
      />
      <SendResult sent={saved.data} error={saved.error} />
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
  const { t } = useI18n();
  const computerSaid = useComputerSaid();
  const base = useMachine().data?.os.variant === 'base';
  const pages = useRoutes(MACHINE_ROUTES);
  const [renaming, setRenaming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const docker = useEverywhere(detail.id, app).data?.hosts;
  const [search] = useSearchParams();
  const backups = useMatch('/computers/:id/backups') !== null;
  const cloud = useCloud(detail.id, backups, search.get('refused'), t);
  const guests = useMatch('/computers/:id/guests') !== null;
  const carriers = useCarriers(detail.id, guests).data;
  const quiet = useQuiet(detail.id);
  const rename = (
    <MenuItem
      icon={Pencil}
      label={t('computers.rename')}
      disabled={!detail.connected}
      onSelect={() => setRenaming(true)}
    />
  );
  const ignoring = {
    ignored: detail.ignored,
    set: (ignored: string[]) => quiet.mutate({ ignored }),
    pending: quiet.isPending,
    error: quiet.error,
  };
  const site = listed.can_add
    ? (mac?: string) =>
        `/computers/sites?${new URLSearchParams({ computer: detail.id, ...(mac && { port: mac }) })}`
    : undefined;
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
      carriers,
      restart: <Alone id={detail.id} />,
      access: <Access detail={detail} listed={listed} />,
    }),
    [app, detail, listed, docker, carriers],
  );
  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title={detail.title}
        state={
          <span className="flex items-center gap-1.5">
            <Status {...computerSaid(detail)} />
            {detail.connected && <AloneState id={detail.id} />}
          </span>
        }
        menu={rename}
        actions={
          <ActionsMenu>
            {rename}
            <MenuSeparator />
            <MenuItem
              icon={Trash2}
              label={t('computers.remove')}
              onSelect={() => setRemoving(true)}
            />
          </ActionsMenu>
        }
      />
      {renaming && <TitleDialog computer={detail} onClose={() => setRenaming(false)} />}
      {removing && <RemoveDialog computer={detail} onClose={() => setRemoving(false)} />}
      <TabLinks
        label={t('machine.pages')}
        // Absolute: under the `:id/*` splat a relative link resolves against the open tab.
        links={MACHINE_PAGES.filter((page) => !page.base || base).map((page) => ({
          to: `/computers/${detail.id}${page.path && `/${page.path}`}`,
          end: page.path === '',
          label: t(page.label),
        }))}
      />
      <MachineSlots value={{ ...slots, cloud, ignoring, site }}>
        <Placed base={`/computers/${detail.id}`}>{pages}</Placed>
      </MachineSlots>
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

/** How many things are wrong with a computer, in the colour of the gravest. */
function FaultNumber({ faults }: { faults: { critical: boolean }[] }) {
  const { formatNumber } = useI18n();
  if (faults.length === 0) return null;
  const critical = faults.some((each) => each.critical);
  return (
    <span className={`text-xs tabular-nums ${critical ? 'text-danger' : 'text-warning'}`}>
      {formatNumber(faults.length)}
    </span>
  );
}

/** That Ponistra, run on this server, would go down with it, beside the machine's state. */
function AloneState({ id }: { id: string }) {
  const { t } = useI18n();
  const alone = useSummary(true).data?.[id]?.alone;
  if (!alone) return null;
  return <Status state="critical" icon={Copy} label={t(`health.standby.problem.${alone}`)} />;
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
  const press = useMenuPress();
  const [adding, setAdding] = useState(false);
  const [chosen, setChosen] = useState('');
  const listed: Person[] = detail[people];
  const words = PEOPLE[people];
  const others = (everyone.data?.users ?? []).filter(
    (person) => !listed.some((each) => each.id === person.id),
  );
  const failed = added.error ?? removed.error;
  const close = () => {
    added.reset();
    setChosen('');
    setAdding(false);
  };
  const add = (event: FormEvent) => {
    event.preventDefault();
    if (chosen) added.mutate(Number(chosen), { onSuccess: close });
  };
  return (
    <Headed
      heading={t(words.heading)}
      action={
        !adding && (
          <IconButton
            disabled={others.length === 0}
            onClick={() => setAdding(true)}
            label={t(words.add)}
          >
            <Plus size={16} aria-hidden />
          </IconButton>
        )
      }
    >
      {adding && (
        <form onSubmit={add} className={inline}>
          <Picker
            label={t(words.add)}
            value={chosen}
            options={[
              ['', ''],
              ...others.map((person): [string, string] => [String(person.id), person.name]),
            ]}
            onChange={setChosen}
          />
          <Button onClick={close}>{t('tree.cancel')}</Button>
          <Button type="submit" tone="primary" disabled={!chosen || added.isPending}>
            {t('computers.manager.addButton')}
          </Button>
        </form>
      )}
      <ul className="flex flex-col gap-1 text-sm">
        {listed.map((person) => (
          <ContextMenuArea
            key={person.id}
            items={
              <MenuItem
                icon={Trash2}
                label={t(words.remove)}
                disabled={(words.keepsOne && listed.length === 1) || removed.isPending}
                onSelect={() => removed.mutate(person.id)}
              />
            }
          >
            <li {...press} tabIndex={0} className="truncate rounded px-2 py-1 select-none">
              {person.name} <span className="text-muted">{person.email}</span>
            </li>
          </ContextMenuArea>
        ))}
      </ul>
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
          <Button disabled={changed.isPending} onClick={() => taskbar(own ? null : listed.taskbar)}>
            {t(own ? 'computers.taskbar.followOffice' : 'computers.taskbar.own')}
          </Button>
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
          <Button disabled={opened.isPending} onClick={() => opened.mutate(secret)}>
            {t('computers.secret.show')}
          </Button>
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
  return (
    <Rename
      title={computer.facts.machine?.title ?? ''}
      name={computer.name}
      renamed={useTitled(computer.id, t)}
      onClose={onClose}
    />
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
              <Button disabled={opened.isPending} onClick={() => opened.mutate('recovery_key')}>
                {t('computers.remove.openKey')}
              </Button>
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

function AddDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [made, setMade] = useState<Prepared | null>(null);
  const [system, setSystem] = useState<'os' | 'other'>('os');
  return (
    <Modal heading={t('computers.add')} wide onClose={onClose}>
      {!made && (
        <Picker
          label={t('watches.machine')}
          value={system}
          onChange={setSystem}
          options={[
            ['os', t('watches.machine.os')],
            ['other', t('watches.machine.other')],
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

/** The installer's network: `dhcp`, or the address with its prefix, `gateway` and `dns`. */
function installNetwork(address: AddressDraft): string {
  if (address.mode !== 'static') return 'dhcp';
  const dns = address.dns.split(/[\s,]+/).filter(Boolean);
  return [
    address.address.trim(),
    'gateway',
    address.gateway.trim(),
    ...(dns.length > 0 ? ['dns', ...dns] : []),
  ].join(' ');
}

type Prepared = Made & { remote: boolean };
const directScript = 'ponistra-inventory-send.py';

function WaitingForInventory({
  id,
  expires,
  accept,
  cancel,
}: {
  id: string;
  expires: string;
  accept: (info: Inventory) => void;
  cancel: () => void;
}) {
  const { t, formatDate } = useI18n();
  const result = useInventory(id);
  const command = 'python3 ' + directScript;
  const receive = useEffectEvent(accept);
  useEffect(() => {
    if (result.data?.inventory) receive(result.data.inventory);
  }, [result.data]);
  return (
    <Headed
      heading={t('computers.install.wait')}
      action={<Button onClick={cancel}>{t('tree.cancel')}</Button>}
    >
      {result.error ? (
        <p role="alert" className="text-danger">
          {refusalText(result.error, t)}
        </p>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 rounded border border-line bg-panel px-3 py-2 font-mono break-all select-all">
              {command}
            </code>
            <CopyButton text={command} label={t('agents.copyCommand')} />
          </div>
          <span role="status">
            {t('computers.code.expires')} {formatDate(expires)}
          </span>
        </>
      )}
    </Headed>
  );
}

function SourceFacts({ source }: { source: Inventory }) {
  const { t } = useI18n();
  return (
    <Headed heading={source.hostname}>
      <Facts>
        <Fact label="computers.install.network">
          {source.network.mac} · {source.network.address}
        </Fact>
        <Fact label="computers.install.router">{source.network.gateway}</Fact>
        <Fact label="machine.network.dns">{source.network.dns.join(', ') || '—'}</Fact>
        <Fact label="machine.network.vlans">{source.vlans.join(', ') || '—'}</Fact>
        <Fact label="machine.backup.datasets">{source.datasets.join(', ') || '—'}</Fact>
        <Fact label="computers.install.mounts">{source.mounts?.join(', ') || '—'}</Fact>
        <Fact label="machine.guests">
          {source.guest_details?.length
            ? source.guest_details.map((g) => (
                <div key={g.kind + g.id}>
                  {[g.kind.toUpperCase(), g.id, g.name, ...g.mounts].filter(Boolean).join(' · ')}
                </div>
              ))
            : source.guests.join(', ') || '—'}
        </Fact>
        <Fact label="computers.install.serialDevices">
          {source.serial_devices.join(', ') || '—'}
        </Fact>
      </Facts>
      {!source.tpm && (
        <strong role="alert" className="text-danger">
          {t('computers.install.noTpm')}
        </strong>
      )}
    </Headed>
  );
}

function Asked({ made, onClose }: { made: (made: Prepared) => void; onClose: () => void }) {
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
  const [address, setAddress] = useState<AddressDraft>(() => drafted({ mode: 'dhcp' }));
  const [keys, setKeys] = useState('');
  const [again, setAgain] = useState('');
  const [source, setSource] = useState<Inventory>();
  const [inventoryRevision, setInventoryRevision] = useState(0);
  const probe = useProbe();
  const [invalid, setInvalid] = useState(false);
  const [policy, setPolicy] = useState<'empty' | 'free' | 'all'>('empty');
  const [quota, setQuota] = useState('');
  const accept = (data: Inventory) => {
    probe.reset();
    setPolicy('empty');
    try {
      const info = inventory(data);
      setKeys('');
      setQuota('');
      setAnswers((before) => ({
        ...before,
        hostname: info.hostname,
        role: 'server',
        serial: info.disks.length === 1 ? info.disks[0].serial : '',
      }));
      setAddress(
        info.network.dynamic
          ? drafted({ mode: 'dhcp' })
          : drafted({ ...info.network, mode: 'static' }),
      );
      setSource(info);
      setInventoryRevision((revision) => revision + 1);
      setInvalid(false);
    } catch {
      setInvalid(true);
    }
  };
  const load = async (file: File) => {
    try {
      if (file.size > 256 * 1024) throw Error();
      accept(JSON.parse(await file.text()));
    } catch {
      setInvalid(true);
    }
  };
  const picker = useFilePicker(([file]) => void load(file), { accept: '.json', multiple: false });
  const set = <K extends keyof Answers>(key: K, value: Answers[K]) =>
    setAnswers((before) => ({ ...before, [key]: value }));
  const differ = answers.password !== again;
  const unaddressed =
    address.mode === 'static' && (address.address.trim() === '' || address.gateway.trim() === '');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (differ || invalid || (source && !answers.serial)) return;
    const workstation = answers.role === 'workstation';
    install.mutate(
      {
        ...answers,
        hostname: answers.hostname.trim() || 'auto',
        network:
          installNetwork(address) +
          (source && address.mode === 'static' ? ' mac ' + source.network.mac : ''),
        erase: policy === 'all',
        ...(policy === 'free' && { beside: true }),
        ...(!workstation && quota && { data_gb: Number(quota) }),
        wifi: workstation ? answers.wifi : '',
        wifi_password: workstation ? answers.wifi_password : '',
        ssh_key: answers.role === 'server' ? keys.split('\n') : [],
      },
      {
        onSuccess: (result) =>
          made({
            ...result,
            remote:
              !!source?.tpm &&
              !workstation &&
              policy === 'all' &&
              address.mode === 'static' &&
              !!address.dns.trim() &&
              !!answers.hostname.trim() &&
              answers.hostname.trim().toLowerCase() !== 'auto' &&
              !!keys.trim() &&
              keys
                .trim()
                .split('\n')
                .every((k) => !k.trim() || /^(ssh-|ecdsa-|sk-)/.test(k.trim())),
          }),
      },
    );
  };
  if (probe.data)
    return (
      <WaitingForInventory
        id={probe.data.id}
        expires={probe.data.expires_at}
        accept={accept}
        cancel={probe.reset}
      />
    );
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {picker.element}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <IconButton
          disabled={probe.isPending}
          onClick={() =>
            probe.mutate(undefined, {
              onSuccess: (result) => saved(result.script, directScript),
            })
          }
          label={t('computers.install.direct')}
        >
          <Download size={16} aria-hidden />
        </IconButton>
        <TextLink href="/api/computers/install/inventory" download>
          {t('computers.install.collect')}
        </TextLink>
        <Button disabled={probe.isPending} onClick={picker.open}>
          {t('computers.install.import')}
        </Button>
      </div>
      {probe.error && (
        <p role="alert" className="text-danger">
          {refusalText(probe.error, t)}
        </p>
      )}
      {invalid && (
        <p role="alert" className="text-danger">
          {t('computers.install.invalid')}
        </p>
      )}
      {source && (
        <>
          <SourceFacts source={source} />
          <ProposeRouter key={inventoryRevision} source={source} />
        </>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Picker
          label={t('computers.install.role')}
          value={answers.role}
          onChange={(value) => set('role', value)}
          options={[
            ['workstation', t('computers.install.role.workstation')],
            ['server', t('computers.install.role.server')],
          ]}
        />
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">{t('computers.install.hostname')}</span>
          <Input
            value={answers.hostname}
            onChange={(event) => set('hostname', event.target.value)}
            placeholder={t('computers.install.hostname.auto')}
            pattern="[A-Za-z0-9]([A-Za-z0-9\-]{0,61}[A-Za-z0-9])?"
          />
        </label>
        <Picker
          label={t('computers.install.language')}
          value={answers.language}
          onChange={(value) => set('language', value)}
          options={[
            ['hr', t('computers.install.language.hr')],
            ['en', t('computers.install.language.en')],
          ]}
        />
        <Picker
          label={t('computers.install.keyboard')}
          value={answers.keyboard}
          onChange={(value) => set('keyboard', value)}
          options={[
            ['', t('computers.install.keyboard.language')],
            ['hr', t('computers.install.keyboard.hr')],
            ['us', t('computers.install.keyboard.us')],
          ]}
        />
        <div className="sm:col-span-2">
          <AddressFields
            draft={address}
            set={setAddress}
            modes={['dhcp', 'static']}
            machine
            label={t('computers.install.network')}
            modeLabel={(mode) =>
              t(`computers.install.network.${mode === 'static' ? mode : 'dhcp'}`)
            }
          />
        </div>
        {answers.role === 'workstation' && (
          <>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">{t('computers.install.wifi')}</span>
              <Input
                value={answers.wifi}
                onChange={(event) => set('wifi', event.target.value)}
                maxLength={32}
              />
            </label>
            {answers.wifi && (
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-muted">{t('computers.install.wifiPassword')}</span>
                <Input
                  type="password"
                  value={answers.wifi_password}
                  onChange={(event) => set('wifi_password', event.target.value)}
                  minLength={8}
                  maxLength={64}
                  required
                  autoComplete="off"
                />
              </label>
            )}
          </>
        )}
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">{t('computers.install.password')}</span>
          <Input
            type="password"
            value={answers.password}
            onChange={(event) => set('password', event.target.value)}
            minLength={8}
            maxLength={128}
            required
            autoComplete="new-password"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">{t('computers.install.passwordAgain')}</span>
          <Input
            type="password"
            value={again}
            onChange={(event) => setAgain(event.target.value)}
            required
            autoComplete="new-password"
            aria-invalid={differ && again !== ''}
          />
        </label>
      </div>
      {answers.role === 'server' && (
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">{t('computers.install.sshKey')}</span>
          <TextArea
            value={keys}
            onChange={(event) => setKeys(event.target.value)}
            rows={3}
            placeholder={t('computers.install.sshExample')}
            className="font-mono"
          />
        </label>
      )}
      {answers.role === 'server' && source && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {!!source.ssh_key?.length && (
            <Button onClick={() => setKeys(source.ssh_key!.join('\n'))}>
              {t('computers.install.useKeys')}
            </Button>
          )}
          {!keys.trim() && <span className="text-danger">{t('computers.install.needsKeys')}</span>}
        </div>
      )}
      {source ? (
        <Picker<string>
          label={t('computers.install.serial')}
          value={answers.serial ?? ''}
          onChange={(value) => {
            set('serial', value);
            setPolicy('empty');
          }}
          options={[
            ['', '—'],
            ...source.disks.map(
              (d) =>
                [
                  d.serial,
                  d.model + ' · ' + d.serial + ' · ' + Math.floor(d.size / 1e9) + ' GB',
                ] as const,
            ),
          ]}
        />
      ) : (
        <label className="flex flex-col gap-1 text-sm">
          {t('computers.install.serial')}
          <Input
            value={answers.serial ?? ''}
            maxLength={128}
            placeholder={t('computers.install.onlyDisk')}
            onChange={(e) => {
              set('serial', e.target.value);
              setPolicy('empty');
            }}
          />
        </label>
      )}
      <Picker
        label={t('computers.install.disk')}
        value={policy}
        onChange={setPolicy}
        options={[
          ['empty', t('computers.install.empty')],
          ['free', t('computers.install.free')],
          ['all', t('computers.install.erase')],
        ]}
      />
      {answers.role === 'server' && (
        <label className="flex flex-col gap-1 text-sm">
          {t('computers.install.quota')}
          <Input
            type="number"
            min={1}
            max={1073741823}
            step={1}
            placeholder={t('computers.install.auto')}
            value={quota}
            onChange={(e) => setQuota(e.target.value)}
          />
        </label>
      )}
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
        <Button onClick={onClose}>{t('tree.cancel')}</Button>
        <Button
          type="submit"
          tone="primary"
          disabled={
            probe.isPending ||
            install.isPending ||
            differ ||
            unaddressed ||
            invalid ||
            (!!source && !answers.serial)
          }
        >
          {t('computers.install.make')}
        </Button>
      </div>
    </form>
  );
}

function saved(conf: string, name = 'install.conf') {
  const address = URL.createObjectURL(new Blob([conf], { type: 'text/plain' }));
  const link = document.createElement('a');
  link.href = address;
  link.download = name;
  link.click();
  URL.revokeObjectURL(address);
}

function Ready({ made, onClose }: { made: Prepared; onClose: () => void }) {
  const remote = useRemoteInstaller();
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
      <div>
        <Button tone="primary" onClick={() => saved(made.conf)}>
          {t('computers.install.download')}
        </Button>
      </div>
      {made.remote && (
        <div>
          <IconButton
            disabled={remote.isPending}
            onClick={() =>
              remote.mutate(made.conf, {
                onSuccess: (result) => saved(result.script, 'ponistra-remote.py'),
              })
            }
            label={t('computers.install.remote')}
          >
            <Download size={16} aria-hidden />
          </IconButton>
          {remote.error && (
            <p role="alert" className="text-danger">
              {refusalText(remote.error, t)}
            </p>
          )}
        </div>
      )}
      {sticks.data && (
        <Headed heading={`${t('computers.sticks')} ${sticks.data.version}`}>
          <ul className="flex flex-col gap-1">
            {(['network', 'full'] as const).map((kind) => (
              <li key={kind} className="flex flex-wrap gap-x-2">
                <TextLink href={sticks.data[kind].url}>
                  {t(`computers.stick.${kind}` as MessageKey)}
                </TextLink>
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
        <Button onClick={onClose}>{t('computers.close')}</Button>
      </div>
    </div>
  );
}
