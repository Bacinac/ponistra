import { Eye, EyeOff } from 'lucide-react';
import { useI18n } from '../i18n';
import { FaultLine } from '../machines/Fault';
import { MenuItem, RowActions } from '../menu';
import { card } from '../machines/parts';
import { ServerActions } from './commands';
import { useFaultIgnored, useSaid, watchError, type Server, type ServerFault } from './data';

/** What is wrong on a server without Ponistra OS, in the shape a machine's faults have: each
 * with what can be done about it and ignoring it, those ignored folded beneath. */
export function ServerFaults({ server }: { server: Server }) {
  const { t } = useI18n();
  if (server.faults.length + server.ignored.length === 0) return null;
  return (
    <section className={card} aria-label={t('machine.alerts')}>
      <h2 className="text-base font-semibold">{t('machine.alerts')}</h2>
      {server.faults.length > 0 && (
        <ul className="flex flex-col gap-2">
          {server.faults.map((each) => (
            <Line key={each.key} server={server.id} fault={each} ignored={false} />
          ))}
        </ul>
      )}
      {server.ignored.length > 0 && (
        <details className="text-sm">
          <summary className="text-muted">
            {t('machine.alerts.ignored')} ({server.ignored.length})
          </summary>
          <ul className="mt-2 flex flex-col gap-2">
            {server.ignored.map((each) => (
              <Line key={each.key} server={server.id} fault={each} ignored />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Line({
  server,
  fault,
  ignored,
}: {
  server: number;
  fault: ServerFault;
  ignored: boolean;
}) {
  const said = useSaid();
  return (
    <FaultLine
      critical={fault.severity === 'critical'}
      text={said(fault.kind, fault.detail, fault.name)}
      to={
        fault.kind === 'container'
          ? `/computers/servers/${server}/containers#container-${fault.name}`
          : undefined
      }
      since={fault.since}
      actions={
        <ServerFaultActions
          server={server}
          kind={fault.kind}
          name={fault.name}
          fault={fault.key}
          ignored={ignored}
        />
      }
    />
  );
}

/** What can be done about a server's fault of `kind` on what `name` names, ignoring it, or
 * hearing it again, in its ⋯. */
export function ServerFaultActions({
  server,
  kind,
  name,
  fault,
  ignored,
}: {
  server: number;
  kind: string;
  name: string;
  fault: string;
  ignored: boolean;
}) {
  const { t } = useI18n();
  const change = useFaultIgnored(server);
  const ignore = (
    <MenuItem
      key="ignore"
      icon={ignored ? Eye : EyeOff}
      label={t(ignored ? 'machine.alert.heed' : 'machine.alert.ignore')}
      disabled={change.isPending}
      onSelect={() => change.mutate({ key: fault, ignored: !ignored })}
    />
  );
  return (
    <span className="flex flex-col items-end">
      {kind === 'container' || kind === 'unit' ? (
        <ServerActions
          server={server}
          of={kind}
          name={name}
          actions={kind === 'container' ? ['start', 'restart', 'logs'] : ['restart', 'logs']}
          more={ignore}
        />
      ) : (
        <RowActions>{ignore}</RowActions>
      )}
      {change.error && (
        <span role="alert" className="text-sm text-danger">
          {watchError(change.error, t)}
        </span>
      )}
    </span>
  );
}
