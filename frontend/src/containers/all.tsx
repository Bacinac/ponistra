import { useState } from 'react';
import { Link } from 'react-router';
import { Frame, Loading } from '../frame';
import { useI18n } from '../i18n';
import { codeText } from '../tree';
import { Opened, type Open } from './aside';
import { dockerError, hostHref, useEverywhere } from './data';
import { ContainerRows } from './rows';

/** The containers of every Docker host the user reaches, each host's as its own page lists them
 * and with what its rows do; a host that cannot be reached is one line with its error. */
export function AllContainersPage() {
  const { t } = useI18n();
  const everywhere = useEverywhere();
  const [open, setOpen] = useState<{ host: string; open: Open } | null>(null);
  const [failed, setFailed] = useState<Error | null>(null);
  const hosts = everywhere.data?.hosts;
  return (
    <Frame title={t('docker.kind.containers')}>
      <div className="flex w-full max-w-5xl flex-col gap-4">
        {everywhere.isPending && <Loading />}
        {everywhere.error && (
          <p className="text-sm whitespace-pre-wrap text-danger">
            {dockerError(everywhere.error, t)}
          </p>
        )}
        {failed && (
          <p className="text-sm whitespace-pre-wrap text-danger">{dockerError(failed, t)}</p>
        )}
        {hosts?.length === 0 && <p className="text-sm text-muted">{t('docker.hostNone')}</p>}
        {hosts?.map((each) => (
          <section key={each.host} aria-label={each.name} className="flex flex-col gap-1">
            <h2 className="font-semibold">
              <Link to={hostHref(each.host)}>{each.name}</Link>
            </h2>
            {each.containers ? (
              <ContainerRows
                host={each.host}
                containers={each.containers}
                onOpen={(given) => setOpen({ host: each.host, open: given })}
                onFailed={setFailed}
              />
            ) : (
              <p className="rounded border border-line px-3 py-1.5 text-sm whitespace-pre-wrap text-danger">
                {[codeText(each.error ?? '', t), each.detail].filter(Boolean).join('\n')}
              </p>
            )}
          </section>
        ))}
      </div>
      {open && <Opened host={open.host} path="" open={open.open} onClose={() => setOpen(null)} />}
    </Frame>
  );
}
