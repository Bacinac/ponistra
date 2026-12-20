import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useI18n } from '../i18n';
import { Line, Lines, SpaceTile, Tile } from '../machines/Line';
import { useFormats } from '../machines/parts';
import { hostError, pageOf, type HostLine } from './data';
import { hostDot } from './guest';

/** The containers of the hosts together; a host that gave none leaves the sum unknown. */
export function ContainersTile({ to, hosts }: { to: string; hosts: HostLine[] }) {
  const { t, formatNumber } = useI18n();
  const sum = (of: 'running' | 'total' | 'failed') =>
    hosts.reduce((all, host) => all + (host.counts?.[of] ?? 0), 0);
  const failed = sum('failed');
  const known = hosts.every((host) => host.counts);
  return (
    <Tile
      to={to}
      label={t('docker.kind.containers')}
      value={known ? `${formatNumber(sum('running'))} / ${formatNumber(sum('total'))}` : null}
      bad={failed > 0}
    >
      {failed > 0 && (
        <span className="text-xs text-danger">
          {t('computers.failed')} {formatNumber(failed)}
        </span>
      )}
    </Tile>
  );
}

/** Servers and Docker hosts, a line each, under the names of what is measured. */
export function ServerLines({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <Lines
      heads={[
        `${t('machine.resource.cpu')} %`,
        `${t('machine.resource.memory')} GB`,
        `${t('computers.disk.fullest')} GB`,
        `${t('machine.chart.network')} MB/s`,
        t('docker.kind.containers'),
        t('machine.guests'),
        t('computers.backup'),
      ]}
    >
      <ul className="flex flex-col gap-2">{children}</ul>
    </Lines>
  );
}

/** A Docker host in the line a server has, its measures what its containers take of it. */
export function DockerLine({ host }: { host: HostLine }) {
  const { t } = useI18n();
  const format = useFormats();
  const href = pageOf(host.host);
  const { disk } = host;
  return (
    <div className="ponistra-card">
      <Line
        label={host.name}
        state={hostDot(host)}
        title={
          <h2 className="truncate font-semibold">
            <Link to={href} className="hover:underline">
              {host.name}
            </Link>
          </h2>
        }
        detail="Docker"
      >
        {host.stopped ? (
          <p className="col-span-full text-sm text-stopped">{t('docker.hostStopped')}</p>
        ) : host.counts ? (
          <>
            <Tile
              to={href}
              label={t('machine.resource.cpu')}
              share={host.cpu}
              value={host.cpu == null ? null : format.share(host.cpu)}
            />
            <Tile
              to={href}
              label={t('machine.resource.memory')}
              share={
                host.memory && host.memory.total > 0
                  ? (100 * host.memory.used) / host.memory.total
                  : null
              }
              value={host.memory ? format.takenOf(host.memory.used, host.memory.total) : null}
            />
            <SpaceTile
              to={href}
              label={t('computers.disk')}
              space={disk}
              bad={(disk?.share ?? 0) >= 90}
            />
            <Tile
              to={href}
              label={t('machine.chart.network')}
              value={host.network == null ? null : format.mbps(host.network)}
            />
            <ContainersTile to={href} hosts={[host]} />
            <Tile label={t('machine.guests')} value={null} />
            <Tile label={t('computers.backup')} value={null} />
          </>
        ) : (
          <p className="col-span-full text-sm whitespace-pre-wrap text-danger">
            {hostError(host, t)}
          </p>
        )}
      </Line>
    </div>
  );
}
