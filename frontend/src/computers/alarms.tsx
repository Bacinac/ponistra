import { useState } from 'react';
import { Link } from 'react-router';
import { useSession } from '../auth';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { useGuests } from '../machines/api';
import { field, primaryButton } from '../styles';
import {
  refusalText,
  useQuiet,
  useServerWatch,
  useServerWatchSaved,
  type Detail,
  type ServerWatch,
} from './data';

const check = 'flex items-center gap-2 text-sm';

function Refusal({ error }: { error: Error | null }) {
  const { t } = useI18n();
  return (
    error && (
      <p role="alert" className="text-sm text-danger">
        {refusalText(error, t)}
      </p>
    )
  );
}

/** What a server's managers are told of when it goes down (AL2), and what the server watches. */
export function ServerAlarms({ detail }: { detail: Detail }) {
  const admin = useSession().data?.user?.is_admin;
  return (
    <>
      <Told detail={detail} />
      {admin && <Watches detail={detail} />}
    </>
  );
}

function Told({ detail }: { detail: Detail }) {
  const { t } = useI18n();
  const guests = useGuests();
  const change = useQuiet(detail.id);
  const { quiet, quiet_guests: silent } = detail;
  const own = (guests.data ?? []).filter(
    (guest) => !guest.replaced_at && !guest.standby_copy && (!guest.owner || guest.autostart),
  );
  const names = [...new Set([...own.map((guest) => guest.name), ...silent])].sort();
  return (
    <Headed heading={t('computers.alarms')}>
      <label className={check}>
        <input
          type="checkbox"
          checked={!quiet}
          disabled={change.isPending}
          onChange={(event) => change.mutate({ quiet: !event.target.checked })}
        />
        {t('computers.alarms.server')}
      </label>
      {names.map((name) => (
        <label key={name} className={check}>
          <input
            type="checkbox"
            checked={!silent.includes(name)}
            disabled={change.isPending}
            onChange={(event) =>
              change.mutate({
                quiet_guests: event.target.checked
                  ? silent.filter((each) => each !== name)
                  : [...silent, name],
              })
            }
          />
          {t('computers.alarms.guest')} {name}
        </label>
      ))}
      <Refusal error={change.error} />
    </Headed>
  );
}

function Watches({ detail }: { detail: Detail }) {
  const { t } = useI18n();
  const watch = useServerWatch(detail.id);
  return (
    <Headed heading={t('computers.watch')}>
      <Refusal error={watch.error} />
      {watch.data && (
        <>
          <WatchState watch={watch.data} />
          <WatchForm key={JSON.stringify(chosen(watch.data))} id={detail.id} watch={watch.data} />
        </>
      )}
    </Headed>
  );
}

const chosen = (watch: ServerWatch) => ({
  ponistra: watch.ponistra,
  computers: Object.fromEntries(
    watch.computers.filter((each) => each.on).map((each) => [each.id, each.address]),
  ),
});

function WatchState({ watch }: { watch: ServerWatch }) {
  const { t, formatDate } = useI18n();
  const { state, targets, error } = watch;
  const asked = watch.ponistra || watch.computers.some((each) => each.on);
  return (
    <>
      {!watch.telegram && (
        <p className="text-sm">
          <Link to="/health" className="text-link hover:underline">
            {t('alarms.telegram')}
          </Link>
          {`: ${t('alarms.off')}`}
        </p>
      )}
      {state === 'unsupported' && (
        <p className="text-sm text-danger">{t('computers.watch.unsupported')}</p>
      )}
      {state === 'failed' && <p className="text-sm text-danger">{t('computers.watch.failed')}</p>}
      {state === 'ok' && asked && targets.length === 0 && watch.telegram && (
        <p className="text-sm text-danger">{t('computers.watch.failed')}</p>
      )}
      {targets.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {targets.map((target) => (
            <li key={target.url} className={target.down_since ? 'text-danger' : undefined}>
              {target.name}:{' '}
              {target.down_since
                ? `${t('computers.watch.down')} ${formatDate(target.down_since)}`
                : t(target.checked_at ? 'health.answers' : 'computers.watch.unchecked')}
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p className="text-sm text-danger">
          {t('alarms.telegram.unsent')} {error}
        </p>
      )}
    </>
  );
}

function WatchForm({ id, watch }: { id: string; watch: ServerWatch }) {
  const { t } = useI18n();
  const [ponistra, setPonistra] = useState(watch.ponistra);
  const [computers, setComputers] = useState(chosen(watch).computers);
  const save = useServerWatchSaved(id);
  const given = { ponistra, computers };
  const changed = JSON.stringify(given) !== JSON.stringify(chosen(watch));
  const toggle = (other: string, address: string | null) =>
    setComputers((now) =>
      Object.fromEntries(
        watch.computers.flatMap((each) => {
          const held = each.id === other ? address : (now[each.id] ?? null);
          return held === null ? [] : [[each.id, held]];
        }),
      ),
    );
  return (
    <form
      className="flex flex-col items-start gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(given);
      }}
    >
      <label className={check}>
        <input
          type="checkbox"
          checked={ponistra}
          disabled={!ponistra && (!watch.telegram || !watch.reachable)}
          onChange={(event) => setPonistra(event.target.checked)}
        />
        Ponistra
      </label>
      {watch.computers.map((each) => (
        <div key={each.id} className="flex min-h-9 flex-wrap items-center gap-3">
          <label className={check}>
            <input
              type="checkbox"
              checked={each.id in computers}
              disabled={!(each.id in computers) && !watch.telegram}
              onChange={(event) => toggle(each.id, event.target.checked ? each.address : null)}
            />
            {each.name}
          </label>
          {each.id in computers && (
            <input
              required
              aria-label={`${t('computers.watch.address')} ${each.name}`}
              placeholder="192.168.1.10"
              spellCheck={false}
              value={computers[each.id]}
              onChange={(event) => toggle(each.id, event.target.value)}
              className={`${field} w-48`}
            />
          )}
        </div>
      ))}
      <Refusal error={save.error} />
      {changed && (
        <button type="submit" disabled={save.isPending} className={primaryButton}>
          {t('alarms.save')}
        </button>
      )}
    </form>
  );
}
