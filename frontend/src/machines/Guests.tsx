import { useState } from 'react';
import { Link } from 'react-router';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { button, primaryButton } from '../styles';
import {
  GROUPS,
  guestClass,
  guestGroup,
  useBackup,
  useGuests,
  useImage,
  useRecipes,
  type Coverage,
  type Guest,
} from './api';
import { LastCopy } from './Backups';
import { Isos } from './Isos';
import { NewGuest } from './NewGuest';
import { Loaded, Pill, table, useFormats, type Tone } from './parts';
import { ProxmoxImport } from './ProxmoxImport';
import { Transfer } from './Transfer';

export function statusTone(status: string): Tone {
  if (status === 'Running') return 'ok';
  if (status === 'Error') return 'bad';
  if (status === 'Stopped') return 'quiet';
  return 'quiet';
}

export function Guests() {
  const { t } = useI18n();
  const guests = useGuests();
  const image = useImage();
  const closed = image.data?.staged_role === 'workstation';
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  return (
    <div className="flex flex-col gap-8">
      <Headed
        heading={t('machine.guests')}
        action={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={button}
              disabled={closed}
              onClick={() => setImporting(true)}
            >
              {t('machine.import')}
            </button>
            <button
              type="button"
              className={primaryButton}
              disabled={closed}
              onClick={() => setCreating(true)}
            >
              {t('machine.guest.new')}
            </button>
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
        {creating && <NewGuest onClose={() => setCreating(false)} />}
        {importing && <ProxmoxImport onClose={() => setImporting(false)} />}
      </Headed>
      <Isos />
      <Transfer />
    </div>
  );
}

function GuestGroups({ guests }: { guests: Guest[] }) {
  const { t } = useI18n();
  const recipes = useRecipes();
  const backup = useBackup();
  const list = recipes.data ?? [];
  const coverage = (name: string) => backup.data?.guests?.find((each) => each.guest === name);
  if (recipes.isPending) return <p className="text-sm text-muted">{t('machine.loading')}</p>;
  return (
    <div className="flex flex-col gap-6">
      {GROUPS.map((group) => {
        const members = guests.filter((guest) => guestGroup(guest, list) === group);
        if (members.length === 0) return null;
        return (
          <section
            key={group}
            aria-label={t(`machine.recipes.${group}`)}
            className="flex flex-col gap-2"
          >
            <h3 className="text-sm font-semibold text-muted">{t(`machine.recipes.${group}`)}</h3>
            <div className="overflow-x-auto">
              <table className={table}>
                <thead>
                  <tr>
                    <th>{t('machine.guest')}</th>
                    <th>{t('machine.state')}</th>
                    <th>{t('machine.guest.class')}</th>
                    <th>{t('machine.memory')}</th>
                    <th>{t('machine.addresses')}</th>
                    <th>{t('machine.snapshots')}</th>
                    <th>{t('machine.backup.last')}</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((guest) => (
                    <GuestRow
                      key={guest.name}
                      guest={guest}
                      runs={list.find((each) => each.id === guest.recipe)?.title}
                      coverage={coverage(guest.name)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}

function GuestRow({
  guest,
  runs,
  coverage,
}: {
  guest: Guest;
  runs: string | undefined;
  coverage: Coverage | undefined;
}) {
  const { t } = useI18n();
  const format = useFormats();
  const kind = guestClass(guest);
  return (
    <tr>
      <td>
        <Link to={encodeURIComponent(guest.name)} className="font-medium text-link hover:underline">
          {guest.name}
        </Link>
        <span className="block text-xs text-muted">
          {[guest.kind, runs || guest.description || guest.recipe, guest.owner]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </td>
      <td>
        <Pill tone={statusTone(guest.status)}>{guest.status}</Pill>
        {guest.error && <span className="block text-xs text-danger">{guest.error}</span>}
        {guest.replaced_at && (
          <span className="block text-xs text-muted">
            {t('machine.guest.replacedAt')} {format.date(guest.replaced_at)}
          </span>
        )}
      </td>
      <td>{kind ? t(`machine.class.${kind}`) : '—'}</td>
      <td className="tabular-nums">
        {guest.memory ? format.bytes(guest.memory) : '—'}
        {guest.memory_limit && <span className="text-xs text-muted"> / {guest.memory_limit}</span>}
      </td>
      <td className="font-mono text-xs">
        {guest.addresses?.map((each) => each.address).join(', ') || '—'}
      </td>
      <td className="tabular-nums">{format.number(guest.snapshots)}</td>
      <td>
        <LastCopy coverage={coverage} />
      </td>
    </tr>
  );
}
