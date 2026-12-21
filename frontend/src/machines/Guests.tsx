import { Disc, Download, LogIn, LogOut, Pencil } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ActionButtons, ChoiceList, useChoice, type ChoiceRow, type RowAction } from '../choice';
import { Headed } from '../headed';
import { ActionsMenu, MenuItem } from '../menu';
import { useI18n } from '../i18n';
import { runActions } from '../pageHead';
import {
  GROUPS,
  guestGroup,
  guestPath,
  underway,
  useBackup,
  useGuests,
  useImage,
  useMachineWrite,
  usePressure,
  useRecipes,
  useRenamed,
  useStandbys,
  type GuestAction,
} from './api';
import type { Coverage, Guest, PressureNow, Recipe } from './contract';
import { LastCopy } from './Backups';
import { Isos } from './Isos';
import { shown as shownAs } from './names';
import { NewGuest } from './NewGuest';
import {
  amount,
  Failure,
  Loaded,
  Pill,
  table,
  useFormats,
  useGuestWords,
  type Tone,
} from './parts';
import { ProxmoxImport } from './ProxmoxImport';
import { Rename } from './Rename';
import { Outdated } from './Resources';
import { useSlots, type Carrier } from './slots';
import { Held, StandbyCopies, StandbyTargets } from './Standby';
import { Receive, Send } from './Transfer';
import { Button } from '../controls';

/** A guest put aside by a restore or standing by as another machine's copy rests as it should. */
export function statusTone({ status, replaced_at, standby_copy }: Guest): Tone {
  if (status === 'Running') return 'ok';
  if (status === 'Error') return 'bad';
  if (status === 'Stopped' && !replaced_at && !standby_copy) return 'stopped';
  return 'quiet';
}

const SYSTEM = 'system';
const OTHER = 'other';
const ROLES: Carrier['role'][] = ['primary', 'standby'];
const ROLE_TONES: Record<Carrier['role'], Tone> = { primary: 'ok', standby: 'quiet' };

const DOCKERS = /^(docker|veth|br-[0-9a-f]{12}$)/;

/** The addresses a guest is reached at, in order: those of Docker's own networks are left out, and
 * IPv6 where it has IPv4. */
function reachedAt(guest: Guest): string[] {
  const own = (guest.addresses ?? [])
    .filter((each) => !DOCKERS.test(each.interface))
    .map((each) => each.address.split('/')[0]);
  const four = own.filter((address) => !address.includes(':'));
  return (four.length ? four : own).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true }),
  );
}

export function Guests() {
  const { t } = useI18n();
  const guests = useGuests();
  const image = useImage();
  const closed = image.data?.staged_role === 'workstation';
  const [open, setOpen] = useState<'new' | 'import' | 'isos' | 'receive' | 'send' | null>(null);
  const close = () => setOpen(null);
  return (
    <div className="flex flex-col gap-8">
      <Headed
        heading={t('machine.guests')}
        action={
          <div className="flex items-center gap-2">
            <ActionsMenu>
              <MenuItem
                icon={Download}
                label={t('machine.import')}
                disabled={closed}
                onSelect={() => setOpen('import')}
              />
              <MenuItem icon={Disc} label={t('machine.isos')} onSelect={() => setOpen('isos')} />
              <MenuItem
                icon={LogIn}
                label={t('machine.transfer.receive')}
                onSelect={() => setOpen('receive')}
              />
              <MenuItem
                icon={LogOut}
                label={t('machine.transfer.send')}
                onSelect={() => setOpen('send')}
              />
            </ActionsMenu>
            <Button tone="primary" disabled={closed} onClick={() => setOpen('new')}>
              {t('machine.guest.new')}
            </Button>
          </div>
        }
      >
        {closed && <p className="text-sm text-muted">{t('machine.guests.closed')}</p>}
        <Loaded query={guests}>
          {(data) =>
            data.length === 0 ? (
              <p className="text-sm text-muted">{t('machine.guests.none')}</p>
            ) : (
              <GuestGroups guests={data} />
            )
          }
        </Loaded>
        {open === 'new' && <NewGuest onClose={close} />}
        {open === 'import' && <ProxmoxImport onClose={close} />}
        {open === 'isos' && <Isos onClose={close} />}
        {open === 'receive' && <Receive onClose={close} />}
        {open === 'send' && <Send onClose={close} />}
      </Headed>
      <StandbyTargets />
      <StandbyCopies />
    </div>
  );
}

function GuestGroups({ guests }: { guests: Guest[] }) {
  const { t } = useI18n();
  const recipes = useRecipes();
  const backup = useBackup();
  const standbys = useStandbys();
  const { guestCount, carriers } = useSlots();
  const pressure = usePressure();
  const loads = pressure.data?.guests;
  const list = recipes.data ?? [];
  const coverage = (name: string) => backup.data?.guests?.find((each) => each.guest === name);
  const ruled = !!backup.data?.rule;
  const roleOf = (guest: Guest) => carriers?.find((each) => each.guest === guest.name)?.role;
  const groupOf = (guest: Guest) => (roleOf(guest) ? SYSTEM : guestGroup(guest, list));
  const groupLabel = (group: string) =>
    group === SYSTEM || group === OTHER
      ? t(`machine.guests.${group}`)
      : t(`machine.recipes.${group as (typeof GROUPS)[number]}`);
  const shown = [
    ...ROLES.flatMap((role) => guests.filter((guest) => roleOf(guest) === role)),
    ...[...GROUPS, OTHER].flatMap((group) => guests.filter((guest) => groupOf(guest) === group)),
  ];
  const choice = useChoice(shown.map((guest) => guest.name));
  const act = useMachineWrite((api, { on, action }: { on: Guest[]; action: GuestAction }) =>
    Promise.all(on.map((guest) => api.send('POST', `${guestPath(guest.name)}/${action}`, {}))),
  );
  const [renaming, setRenaming] = useState<Guest | null>(null);
  if (recipes.isPending) return <p className="text-sm text-muted">{t('machine.loading')}</p>;
  const settled = (on: Guest[]) => act.isPending || on.some(underway);
  const running = (guest: Guest) => guest.status === 'Running';
  const actionsOf = (on: Guest[]): RowAction[] => [
    ...runActions(
      t,
      {
        start: settled(on) || on.some((guest) => running(guest) || guest.status === 'Error'),
        restart: settled(on) || !on.every(running),
        stop: settled(on) || !on.every(running),
      },
      (action) => act.mutate({ on, action }),
    ),
    {
      icon: Pencil,
      label: t('computers.rename'),
      disabled: on.length !== 1,
      onSelect: () => setRenaming(on[0]),
    },
  ];
  return (
    <div className="flex flex-col gap-2">
      {guests.some((guest) => !guest.resources) && <Outdated />}
      <Failure error={act.error} />
      {renaming && <GuestRename guest={renaming} onClose={() => setRenaming(null)} />}
      <div className="overflow-x-auto">
        <ChoiceList
          items={shown}
          idOf={(guest) => guest.name}
          choice={choice}
          label={t('machine.guests')}
          shape="table"
          className={table}
          groupOf={groupOf}
          groupLabel={groupLabel}
          heading={(group) => (
            <h3 className="text-sm font-semibold text-muted">{groupLabel(group)}</h3>
          )}
          head={
            <>
              <th>{t('machine.guest')}</th>
              <th>{t('machine.addresses')}</th>
              <th>{t('machine.state')}</th>
              <th className="text-right!">{t('machine.resource.cpu')} %</th>
              <th className="text-right!">{t('machine.resource.memory')} GB</th>
              <th className="text-right!">{t('machine.chart.network')} MB/s</th>
              {guestCount && <th>{t('docker.kind.containers')}</th>}
              <th>{t('machine.backup.last')}</th>
              <th />
            </>
          }
          actions={actionsOf}
        >
          {(guest, { opener, choosing }) => (
            <GuestRow
              guest={guest}
              opener={opener}
              recipe={list.find((each) => each.id === guest.recipe)}
              role={roleOf(guest)}
              load={loads?.find((each) => each.name === guest.name)}
              containers={guestCount && <td>{guestCount(guest)}</td>}
              coverage={coverage(guest.name)}
              ruled={ruled}
              held={standbys.data?.find((each) => each.guest === guest.name)?.held}
              actions={
                choosing ? [] : actionsOf([guest]).slice(...(running(guest) ? [1, 3] : [0, 1]))
              }
            />
          )}
        </ChoiceList>
      </div>
    </div>
  );
}

/** The guest's name for people, which its machine keeps. */
export function GuestRename({ guest, onClose }: { guest: Guest; onClose: () => void }) {
  return (
    <Rename
      title={guest.title ?? ''}
      name={guest.name}
      renamed={useRenamed(guestPath(guest.name))}
      onClose={onClose}
    />
  );
}

function GuestRow({
  guest,
  opener,
  recipe,
  role,
  load,
  containers,
  coverage,
  ruled,
  held,
  actions,
}: {
  guest: Guest;
  opener: ChoiceRow['opener'];
  recipe: Recipe | undefined;
  role: Carrier['role'] | undefined;
  load: PressureNow['guests'][number] | undefined;
  containers: ReactNode;
  coverage: Coverage | undefined;
  ruled: boolean;
  held: string | undefined;
  actions: RowAction[];
}) {
  const { t, formatAmount } = useI18n();
  const format = useFormats();
  const words = useGuestWords();
  const addresses = reachedAt(guest);
  return (
    <>
      <td>
        <Link
          {...opener}
          to={encodeURIComponent(guest.name)}
          className="font-medium text-link hover:underline"
        >
          {shownAs(guest)}
        </Link>
        <span className="block text-xs text-muted">
          {[words.kind(guest.kind), recipe?.title || guest.recipe, guest.owner]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </td>
      <td className="font-mono text-xs whitespace-nowrap" title={addresses.join('\n')}>
        {addresses.slice(0, 2).map((address) => (
          <span key={address} className="block">
            {address}
          </span>
        ))}
        {addresses.length > 2 && <span className="block text-muted">+{addresses.length - 2}</span>}
        {addresses.length === 0 && '—'}
      </td>
      <td>
        <Pill tone={statusTone(guest)}>{words.status(guest.status)}</Pill>
        {role && (
          <>
            {' '}
            <Pill tone={ROLE_TONES[role]}>{t(`machine.guest.role.${role}`)}</Pill>
          </>
        )}
        {held && <Held reason={held} />}
        {guest.error && <span className="block text-xs text-danger">{guest.error}</span>}
        {guest.replaced_at && (
          <span className="block text-xs text-muted">
            {t('machine.guest.replacedAt')} {format.date(guest.replaced_at)}
          </span>
        )}
      </td>
      <td className={amount}>
        {load && guest.resources
          ? formatAmount((load.values.cpu / guest.resources.cpu.cores) * 100)
          : '—'}
      </td>
      <td className={amount}>
        {guest.memory ? formatAmount(guest.memory / 1e9) : '—'}
        {guest.resources && (
          <span className="text-xs text-muted">
            {' '}
            / {formatAmount(guest.resources.memory.limit / 1e9)}
          </span>
        )}
      </td>
      <td className={amount}>
        {load ? formatAmount((load.values.receive + load.values.send) / 1e6) : '—'}
      </td>
      {containers}
      <td className="whitespace-nowrap">
        <LastCopy coverage={coverage} ruled={ruled} />
      </td>
      <td className="pr-0! text-right whitespace-nowrap">
        <ActionButtons actions={actions} />
      </td>
    </>
  );
}
