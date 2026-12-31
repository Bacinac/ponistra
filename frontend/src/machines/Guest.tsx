import { Pencil, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useContext, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ConfirmDialog } from '../dialogs';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { ActionsMenu, MenuItem, MenuSeparator } from '../menu';
import { PageHead, RunButtons } from '../pageHead';
import { runActions } from '../runActions';
import { button } from '../styles';
import { GuestBackup } from './Backups';
import {
  foreign,
  guestClass,
  guestKeep,
  guestPath,
  MachineAccount,
  MachineError,
  underway,
  unsupported,
  useGuest,
  useGuestUpdates,
  useHistory,
  usePressure,
  useMachineWrite,
  useRecipes,
  useStandbyCopies,
  type GuestAction,
} from './api';
import type { Guest as GuestData } from './contract';
import { Firewall } from './Firewall';
import { GuestNetwork } from './GuestNetwork';
import { GuestSettings, UpdatesState } from './GuestSettings';
import { GuestStorage } from './GuestStorage';
import { GuestRename, GuestStatus } from './Guests';
import { Graphics } from './Graphics';
import { Load } from './Load';
import { guestPoints } from './points';
import { shown } from './names';
import { Fact, Facts, Failure, Loaded, Problem } from './parts';
import { useFormats, useGuestWords, useKeeps, useProcessors } from './words';
import { PressureHistory, Sampled } from './Pressure';
import { MemoryUsed, Outdated } from './Resources';
import { useSlots } from './slots';
import { Snapshots } from './Snapshots';
import { GuestStandby } from './Standby';
import { BackLink, Button, Tabs, TextLink } from '../controls';
import { Tasks } from './Tasks';

const BUSY: Record<GuestAction, MessageKey> = {
  start: 'machine.guest.starting',
  stop: 'machine.guest.stopping',
  restart: 'machine.guest.restarting',
};

export function Guest() {
  const { name = '' } = useParams();
  const guest = useGuest(name);
  return (
    <div className="flex flex-col gap-6">
      <BackLink to=".." relative="path">
        {useI18n().t('machine.guests')}
      </BackLink>
      <Loaded query={guest}>{(data) => <GuestParts guest={data} />}</Loaded>
    </div>
  );
}

function GuestLoad({ guest }: { guest: GuestData }) {
  const { t } = useI18n();
  const history = useHistory('90m', guest.name);
  const cards = usePressure().data?.gpus;
  const { resources } = guest;
  return (
    <>
      <section aria-label={t('machine.page.pressure')}>
        {resources ? (
          <Sampled query={history}>
            {(points) => (
              <Load
                points={guestPoints(points, resources.cpu.cores)}
                memory={resources.memory.limit}
                to="?tab=history"
              />
            )}
          </Sampled>
        ) : (
          <Outdated />
        )}
      </section>
      <Graphics points={history.data?.points} cards={cards} guest={guest.name} to="?tab=history" />
    </>
  );
}

function GuestParts({ guest }: { guest: GuestData }) {
  const { t } = useI18n();
  const format = useFormats();
  const processors = useProcessors();
  const { resources } = guest;
  const memory = resources?.memory;
  const keeps = useKeeps();
  const words = useGuestWords();
  const containers = useSlots().guestContainers?.(guest);
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const [setting, setSetting] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const recipe = useRecipes().data?.find((each) => each.id === guest.recipe)?.title ?? guest.recipe;
  // The settings came to the agent together with the updates, which can be asked for unchanged.
  const old = unsupported(useGuestUpdates(guest.name).error);
  const act = useMachineWrite((api, { action, force }: { action: GuestAction; force: boolean }) =>
    api.send('POST', `${guestPath(guest.name)}/${action}`, force ? { force } : {}),
  );
  const remove = useMachineWrite(
    (api, force: boolean) =>
      api.send('DELETE', guestPath(guest.name), force ? { force } : undefined),
    () => navigate('..', { relative: 'path' }),
  );
  // A standby copy that has run holds what its source lacks, and the agent says so with 409.
  const kept =
    remove.error instanceof MachineError && remove.error.status === 409 && !remove.variables;
  const copy = useStandbyCopies().data?.find((each) => each.guest === guest.name);
  // An agent without `ran` deletes a copy that ran without asking.
  const unguarded = !!guest.standby_copy && !!copy && copy.ran === undefined;
  const running = guest.status === 'Running';
  const settled = !underway(guest) && guest.status !== 'Error';
  const busy = act.isPending || remove.isPending || underway(guest);
  const failed = act.error instanceof MachineError && act.variables?.action !== 'start';
  const kind = guestClass(guest);
  const others = foreign(guest, useContext(MachineAccount));
  const rename = (
    <MenuItem icon={Pencil} label={t('computers.rename')} onSelect={() => setRenaming(true)} />
  );
  const details = (
    <Facts>
      <Fact label="machine.name.technical">
        <span className="font-mono text-xs">{guest.name}</span>
      </Fact>
      <Fact label="machine.guest.kind">{words.kind(guest.kind)}</Fact>
      {recipe && <Fact label="machine.guest.template">{recipe}</Fact>}
      {guest.description && guest.description !== recipe && (
        <Fact label="machine.guest.description">
          <span className="whitespace-pre-wrap">{guest.description}</span>
        </Fact>
      )}
      <Fact label="machine.guest.class">{kind ? t(`machine.class.${kind}`) : '—'}</Fact>
      {guest.owner && <Fact label="machine.guest.owner">{guest.owner}</Fact>}
      <Fact label="machine.guest.autostart">
        {t(guest.autostart ? 'machine.yes' : 'machine.no')}
      </Fact>
      <Fact label="machine.resource.cpu">
        {resources ? processors(resources.cpu, true) : <Outdated />}
      </Fact>
      <Fact label="machine.memory">
        {running ? (
          <MemoryUsed guest={guest.name} limit={memory?.limit} />
        ) : (
          `—${memory ? ` / ${format.space(memory.limit)}` : ''}`
        )}
        <span className="text-xs text-muted">
          {guest.memory > 0 && ` · ${t('machine.guest.cached')} ${format.space(guest.memory)}`}
          {memory &&
            guest.kind === 'lxc' &&
            ` · ${t('machine.guest.guarantee')} ${format.space(memory.guarantee)}`}
          {!!memory?.hotplug && ` · ${t('machine.guest.hotplug')} ${format.space(memory.hotplug)}`}
          {guest.memory_peak > 0 &&
            ` · ${t('machine.guest.peak')} ${format.space(guest.memory_peak)}`}
        </span>
      </Fact>
      <Fact label="machine.addresses">
        <span className="font-mono text-xs">
          {guest.addresses?.map((each) => `${each.address} (${each.interface})`).join(', ') || '—'}
        </span>
      </Fact>
      {running && <Fact label="machine.guest.processes">{format.number(guest.processes)}</Fact>}
      <Fact label="machine.guest.updates">
        <UpdatesState guest={guest.name} />
      </Fact>
      <Fact label="machine.guest.snapshotPolicy">
        {guest.keep_error ? (
          <span className="text-danger">{guest.keep_error}</span>
        ) : (
          keeps(guestKeep(guest)) || '—'
        )}
      </Fact>
      <Fact label="machine.guest.createdAt">{format.date(guest.created_at)}</Fact>
      <Fact label="machine.guest.lastUsedAt">{format.date(guest.last_used_at)}</Fact>
    </Facts>
  );

  return (
    <>
      {renaming && <GuestRename guest={guest} onClose={() => setRenaming(false)} />}
      <section aria-label={shown(guest)} className="flex min-w-0 flex-col gap-4">
        <PageHead
          nested
          title={shown(guest)}
          state={<GuestStatus guest={guest} />}
          menu={rename}
          actions={
            <>
              {running &&
                !others &&
                (guest.kind === 'vm' ? (['vga', 'console'] as const) : (['console'] as const)).map(
                  (type) => (
                    <Link key={type} to={`console?type=${type}`} className={button}>
                      {t(
                        type === 'vga'
                          ? 'machine.console.screen'
                          : guest.kind === 'vm'
                            ? 'machine.console.serial'
                            : 'machine.console.text',
                      )}
                    </Link>
                  ),
                )}
              {running && !others && (
                <Link
                  to={`../../journal?guest=${encodeURIComponent(guest.name)}`}
                  relative="path"
                  className={button}
                >
                  {t('machine.journal')}
                </Link>
              )}
              {settled && (
                <RunButtons
                  actions={runActions(
                    t,
                    { start: busy || running, restart: busy || !running, stop: busy || !running },
                    (action) => act.mutate({ action, force: false }),
                  )}
                />
              )}
              <ActionsMenu>
                {rename}
                {settled && (
                  <MenuItem
                    icon={SlidersHorizontal}
                    label={t('machine.guest.settings')}
                    disabled={busy || old}
                    hint={old ? t('machine.unsupported') : undefined}
                    onSelect={() => setSetting(true)}
                  />
                )}
                <MenuSeparator />
                <MenuItem
                  icon={Trash2}
                  label={t('machine.guest.delete')}
                  disabled={act.isPending || remove.isPending || underway(guest)}
                  onSelect={() => setDeleting(true)}
                />
              </ActionsMenu>
            </>
          }
        />
        {guest.error && <p className="text-sm text-danger">{guest.error}</p>}
        {guest.result && <p className="text-sm break-words whitespace-pre-wrap">{guest.result}</p>}
        {act.isPending && (
          <p role="status" className="text-sm text-muted">
            {t(BUSY[act.variables.action])}
          </p>
        )}
        <Failure error={act.error} />
        {failed && act.variables && !act.variables.force && (
          <div>
            <Button
              tone="danger"
              onClick={() => act.mutate({ action: act.variables!.action, force: true })}
            >
              {t(
                act.variables.action === 'stop'
                  ? 'machine.guest.forceStop'
                  : 'machine.guest.forceRestart',
              )}
            </Button>
          </div>
        )}
        <Failure error={kept ? null : remove.error} />
        {guest.previous && (
          <p className="text-sm">
            {t('machine.guest.restoredFrom')}{' '}
            <span className="font-medium">{guest.restored_from}</span>.{' '}
            {t('machine.guest.previousKept')}{' '}
            <TextLink to={`../${encodeURIComponent(guest.previous)}`} relative="path">
              {guest.previous}
            </TextLink>
            .
          </p>
        )}
        {!guest.previous && guest.restored_from && (
          <p className="text-sm">
            {t('machine.guest.restoredFrom')}{' '}
            <span className="font-medium">{guest.restored_from}</span>
          </p>
        )}
        {guest.replaced_at && (
          <p className="text-sm">
            {t('machine.guest.replaced')} {format.date(guest.replaced_at)}
          </p>
        )}
      </section>
      {running && <GuestLoad guest={guest} />}
      <Tabs
        label={shown(guest)}
        tabs={[
          ...(containers
            ? [{ id: 'containers', label: t('docker.kind.containers'), content: () => containers }]
            : []),
          { id: 'details', label: t('machine.guest.details'), content: () => details },
          ...(!settled
            ? []
            : [
                {
                  id: 'network',
                  label: t('machine.network'),
                  content: () => <GuestNetwork guest={guest} />,
                },
                {
                  id: 'storage',
                  label: t('machine.page.storage'),
                  content: () => <GuestStorage guest={guest} />,
                },
                {
                  id: 'snapshots',
                  label: t('machine.snapshots'),
                  content: () => <Snapshots guest={guest} files={!others} />,
                },
                {
                  id: 'backup',
                  label: t('machine.backup'),
                  content: () => (
                    <>
                      <GuestBackup guest={guest} />
                      <GuestStandby guest={guest.name} />
                    </>
                  ),
                },
                {
                  id: 'firewall',
                  label: t('machine.firewall'),
                  content: () => <Firewall guest={guest.name} />,
                },
                {
                  id: 'history',
                  label: t('machine.page.pressure'),
                  content: () => <PressureHistory guest={guest.name} />,
                },
              ]),
          {
            id: 'tasks',
            label: t('machine.tasks'),
            content: () => <Tasks target={guest.name} />,
          },
        ]}
      />
      {setting && <GuestSettings guest={guest} onClose={() => setSetting(false)} />}
      {deleting && (
        <ConfirmDialog
          heading={t('machine.guest.deleteHeading')}
          confirmLabel={t('machine.guest.delete')}
          onConfirm={() => remove.mutate(false)}
          onClose={() => setDeleting(false)}
        >
          {t(
            guest.status === 'Error'
              ? 'machine.guest.deleteFailed'
              : guest.replaced_at
                ? 'machine.guest.deleteReplaced'
                : 'machine.guest.deleteText',
          )}
          {unguarded && <Problem message={t('machine.guest.deleteOutdated')} />}
        </ConfirmDialog>
      )}
      {kept && (
        <ConfirmDialog
          heading={t('machine.guest.deleteRanHeading')}
          confirmLabel={t('machine.guest.deleteRan')}
          onConfirm={() => remove.mutate(true)}
          onClose={() => remove.reset()}
        >
          {remove.error?.message} {t('machine.guest.deleteRanText')}
        </ConfirmDialog>
      )}
    </>
  );
}
