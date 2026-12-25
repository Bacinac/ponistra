import { Layers } from 'lucide-react';
import { Link } from 'react-router';
import { Status } from '../controls';
import { useI18n } from '../i18n';
import type { Said } from '../machines/Line';
import { shown } from '../machines/names';
import { button } from '../styles';
import {
  containerHref,
  dockerError,
  guestHost,
  hostError,
  hostHref,
  pageOf,
  useEverywhere,
  type HostLine,
} from './data';
import { Stacks } from './stacks';

function useGuestHost(computer: string, guest: string) {
  const host = guestHost(computer, guest);
  return useEverywhere(computer).data?.hosts.find((each) => each.host === host);
}

/** A guest's containers in its row: how many run; nothing for a guest without Docker. */
export function GuestCount({ computer, guest }: { computer: string; guest: string }) {
  const { t, formatNumber } = useI18n();
  const found = useGuestHost(computer, guest);
  if (!found || found.stopped) return null;
  if (!found.counts) return <Status state="unreachable" label={hostError(found, t)} />;
  const { running, total, failed } = found.counts;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Link to={pageOf(found.host)} className="tabular-nums hover:underline">
        {formatNumber(running)} / {formatNumber(total)}
      </Link>
      {failed > 0 && (
        <span className="inline-flex items-center gap-1 tabular-nums">
          <Status state="critical" label={t('computers.failed')} size={14} />
          {formatNumber(failed)}
        </span>
      )}
    </span>
  );
}

/** A guest's containers by stack on its page. */
export function GuestContainers({ host }: { host: HostLine }) {
  const { t } = useI18n();
  if (host.stopped) return null;
  if (!host.counts) return <Status state="unreachable" label={hostError(host, t)} />;
  return (
    <>
      <Stacks host={host.host} />
      <div>
        <Link to={hostHref(host.host)} className={button}>
          <Layers size={16} aria-hidden />
          {t('docker.held')}
        </Link>
      </div>
    </>
  );
}

/** What does not work of one Docker host: its failed containers, each the way to its page, or why
 * its Docker does not answer. */
function Failing({ host }: { host: HostLine }) {
  const { t } = useI18n();
  if (!host.counts) return <Status state="unreachable" label={hostError(host, t)} />;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <Status state="critical" label={t('docker.failed')} />
      <span className="min-w-0">
        {host.failed?.map((each, index) => (
          <span key={each.id}>
            {index > 0 && ', '}
            <Link
              to={containerHref(host.host, each.name)}
              title={each.status}
              className="hover:underline"
            >
              {shown(each)}
            </Link>
          </span>
        ))}
      </span>
    </span>
  );
}

export const failing = (host: HostLine) =>
  !host.stopped && (!host.counts || host.counts.failed > 0);

/** A Docker host's state with its words: stopped, out of reach, failing containers or running. */
export function useHostSaid() {
  const { t, formatNumber } = useI18n();
  return (host: HostLine): Said => {
    if (host.stopped) return { state: 'stopped', label: t('docker.hostStopped') };
    if (!host.counts) return { state: 'unreachable', label: hostError(host, t) };
    if (host.counts.failed > 0)
      return {
        state: 'critical',
        label: `${t('docker.failed')}: ${formatNumber(host.counts.failed)}`,
      };
    return { state: 'running', label: t('machine.guest.status.Running') };
  };
}

/** What of Docker in the machine's guests does not work; nothing while all of it works. */
export function FailedContainers({ computer }: { computer: string }) {
  const { t } = useI18n();
  const everywhere = useEverywhere(computer);
  const hosts = everywhere.data?.hosts.filter(failing);
  if (everywhere.error)
    return <Status state="unreachable" label={dockerError(everywhere.error, t)} />;
  if (!hosts?.length) return null;
  return (
    <section
      aria-label={t('docker.failed')}
      className="rounded-lg border border-danger bg-raised px-4 py-2 text-sm"
    >
      <ul className="flex flex-col gap-1">
        {hosts.map((each) => (
          <li key={each.host} className="flex gap-3">
            <Link to={pageOf(each.host)} className="shrink-0 font-semibold hover:underline">
              {each.guest}
            </Link>
            <Failing host={each} />
          </li>
        ))}
      </ul>
    </section>
  );
}
