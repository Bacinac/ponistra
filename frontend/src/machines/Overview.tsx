import { Link } from 'react-router';
import { useI18n } from '../i18n';
import { Alerts } from './Alerts';
import {
  underway,
  useGuests,
  useHealth,
  useHistory,
  useMachine,
  useStandbys,
  type Guest,
} from './api';
import { statusTone } from './Guests';
import { Load, machinePoints } from './Load';
import { card, Failure, HealthPill, Loaded, Pill } from './parts';
import { Sampled } from './Pressure';
import { useSlots } from './slots';
import { Held } from './Standby';

/** The machine at a glance: what is wrong, only where something is, its load, and what should run
 * and does not. */
export function Overview() {
  const { t } = useI18n();
  const machine = useMachine();
  const history = useHistory('90m');
  const { failedContainers } = useSlots();
  return (
    <div className="flex flex-col gap-4">
      <Loaded query={machine}>
        {({ hardware, os }) => (
          <>
            <div className="flex flex-wrap gap-4 empty:hidden *:min-w-72 *:flex-1">
              <Alerts />
              <Faults />
            </div>
            <section aria-label={t('machine.page.pressure')}>
              <Sampled query={history}>
                {(points) => (
                  <Load
                    points={machinePoints(points, hardware.cpus)}
                    memory={hardware.memory}
                    to="pressure"
                  />
                )}
              </Sampled>
            </section>
            {os.variant === 'base' && <DownGuests />}
          </>
        )}
      </Loaded>
      {failedContainers}
    </div>
  );
}

function Faults() {
  const { t } = useI18n();
  const health = useHealth();
  if (!health.data) return <Failure error={health.error} />;
  const { state, faults, failed_units: units } = health.data;
  if (state === 'green' && faults.length === 0 && units.length === 0) return null;
  return (
    <section className={card} aria-label={t('machine.health')}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{t('machine.health')}</h2>
        <HealthPill state={state} />
      </div>
      {faults.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {faults.map((fault) => (
            <li key={fault.name}>
              <span className="font-medium">{fault.name}</span>
              <span className="text-muted"> · {fault.text}</span>
            </li>
          ))}
        </ul>
      )}
      {units.length > 0 && (
        <div className="flex flex-col gap-1 text-sm">
          <h3 className="text-muted">{t('machine.health.failedUnits')}</h3>
          <ul className="flex flex-wrap gap-1.5">
            {units.map((unit) => (
              <li key={unit}>
                <Pill tone="bad">{unit}</Pill>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Whether a guest should run and does not: one that does not start with the machine was stopped
 * on purpose, and one a restore replaced only waits to be deleted. */
function down(guest: Guest): boolean {
  if (guest.status === 'Error') return true;
  return guest.autostart && guest.status !== 'Running' && !underway(guest) && !guest.replaced_at;
}

function DownGuests() {
  const { t } = useI18n();
  const guests = useGuests();
  const standbys = useStandbys();
  if (!guests.data) return <Failure error={guests.error} />;
  const shown = guests.data.filter(down);
  if (shown.length === 0) return null;
  return (
    <section className={card} aria-label={t('machine.guests.down')}>
      <h2 className="text-base font-semibold">{t('machine.guests.down')}</h2>
      <ul className="flex flex-col gap-2 text-sm">
        {shown.map((guest) => {
          const held = standbys.data?.find((each) => each.guest === guest.name)?.held;
          return (
            <li key={guest.name} className="flex flex-wrap items-center gap-2">
              <Link
                to={`guests/${encodeURIComponent(guest.name)}`}
                className="font-medium text-link hover:underline"
              >
                {guest.name}
              </Link>
              <Pill tone={statusTone(guest.status)}>{guest.status}</Pill>
              {held && <Held reason={held} />}
              {guest.error && <span className="text-danger">{guest.error}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
