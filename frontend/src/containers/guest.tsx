import { useState } from 'react';
import { Link } from 'react-router';
import { useI18n } from '../i18n';
import { Opened, type Open } from './aside';
import { dockerError, guestHost, hostError, hostHref, useEverywhere, type Container } from './data';
import { ContainerRows, HostFailure } from './rows';

/** The containers by the stack compose made them in, those outside any last. */
function stacks(containers: Container[]): [string, Container[]][] {
  const found = new Map<string, Container[]>();
  for (const each of containers) {
    const project = each.project ?? '';
    found.set(project, [...(found.get(project) ?? []), each]);
  }
  return [...found].sort(([a], [b]) => Number(!a) - Number(!b) || a.localeCompare(b));
}

/** A guest's containers by stack on its machine's pages (RC43); nothing for a guest without
 * Docker. */
export function GuestContainers({ computer, guest }: { computer: string; guest: string }) {
  const { t } = useI18n();
  const everywhere = useEverywhere(computer);
  const [open, setOpen] = useState<Open>(null);
  const [failed, setFailed] = useState<Error | null>(null);
  const host = guestHost(computer, guest);
  const found = everywhere.data?.hosts.find((each) => each.host === host);
  if (!found) return null;
  if (!found.containers) return <HostFailure>{hostError(found, t)}</HostFailure>;
  return (
    <div className="flex flex-col gap-2">
      {failed && (
        <p className="text-sm whitespace-pre-wrap text-danger">{dockerError(failed, t)}</p>
      )}
      {stacks(found.containers).map(([project, containers]) => (
        <section key={project} aria-label={project || t('docker.noStack')}>
          <h4 className="text-sm text-muted">{project || t('docker.noStack')}</h4>
          <ContainerRows
            host={host}
            containers={containers}
            onOpen={setOpen}
            onFailed={setFailed}
            inStack
          />
        </section>
      ))}
      <Opened host={host} path="" open={open} onClose={() => setOpen(null)} />
    </div>
  );
}

/** What of Docker in the machine's guests does not work: the failed containers, and the guests
 * whose Docker does not answer; nothing while all of it works. */
export function FailedContainers({ computer }: { computer: string }) {
  const { t } = useI18n();
  const everywhere = useEverywhere(computer);
  const [open, setOpen] = useState<{ host: string; open: Open } | null>(null);
  const [failed, setFailed] = useState<Error | null>(null);
  const hosts = everywhere.data?.hosts.filter((each) => !each.counts || each.counts.failed > 0);
  if (everywhere.error) return <HostFailure>{dockerError(everywhere.error, t)}</HostFailure>;
  if (!hosts?.length) return null;
  return (
    <section aria-label={t('docker.failed')} className="flex flex-col gap-2">
      <h3 className="font-semibold">{t('docker.failed')}</h3>
      {failed && (
        <p className="text-sm whitespace-pre-wrap text-danger">{dockerError(failed, t)}</p>
      )}
      {hosts.map((each) => (
        <div key={each.host}>
          <Link to={hostHref(each.host)} className="text-sm text-muted">
            {each.guest}
          </Link>
          {each.containers ? (
            <ContainerRows
              host={each.host}
              containers={each.containers.filter((container) => container.failed)}
              onOpen={(given) => setOpen({ host: each.host, open: given })}
              onFailed={setFailed}
            />
          ) : (
            <HostFailure>{hostError(each, t)}</HostFailure>
          )}
        </div>
      ))}
      {open && <Opened host={open.host} path="" open={open.open} onClose={() => setOpen(null)} />}
    </section>
  );
}
