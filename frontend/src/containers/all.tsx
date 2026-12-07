import { useState } from 'react';
import { Link } from 'react-router';
import { useSession } from '../auth';
import { Loading } from '../frame';
import { useI18n } from '../i18n';
import { DockerHostsSection } from './admin';
import { Opened, type Open } from './aside';
import { dockerError, hostError, hostHref, useEverywhere } from './data';
import { ContainerRows, HostFailure } from './rows';

/** The containers of every Docker host the user reaches (RC43), each host's as its own page lists
 * them and with what its rows do, the hosts with a failure first; a host that cannot be reached is
 * one line with its error. An administrator sets up the hosts below. */
export function ContainersView() {
  const { t } = useI18n();
  const admin = Boolean(useSession().data?.user?.is_admin);
  const everywhere = useEverywhere();
  const [open, setOpen] = useState<{ host: string; open: Open } | null>(null);
  const [failed, setFailed] = useState<Error | null>(null);
  const hosts = everywhere.data?.hosts;
  return (
    <div className="flex w-full max-w-5xl flex-col gap-4">
      <h2 className="text-lg font-semibold">{t('docker.kind.containers')}</h2>
      {everywhere.isPending && <Loading />}
      {everywhere.error && (
        <p className="text-sm whitespace-pre-wrap text-danger">
          {dockerError(everywhere.error, t)}
        </p>
      )}
      {failed && (
        <p className="text-sm whitespace-pre-wrap text-danger">{dockerError(failed, t)}</p>
      )}
      {hosts?.length === 0 && !admin && (
        <p className="text-sm text-muted">{t('docker.hostNone')}</p>
      )}
      {hosts?.map((each) => (
        <section key={each.host} aria-label={each.name} className="flex flex-col gap-1">
          <h3 className="font-semibold">
            <Link to={hostHref(each.host)}>{each.name}</Link>
          </h3>
          {each.containers ? (
            <ContainerRows
              host={each.host}
              containers={each.containers}
              onOpen={(given) => setOpen({ host: each.host, open: given })}
              onFailed={setFailed}
            />
          ) : (
            <HostFailure>{hostError(each, t)}</HostFailure>
          )}
        </section>
      ))}
      {admin && <DockerHostsSection />}
      {open && <Opened host={open.host} path="" open={open.open} onClose={() => setOpen(null)} />}
    </div>
  );
}
