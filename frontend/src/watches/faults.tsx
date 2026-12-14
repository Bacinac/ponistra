import { Button } from '../controls';
import { useI18n } from '../i18n';
import { FaultLine } from '../machines/Fault';
import { card } from '../machines/parts';
import { ServerActions } from './commands';
import { useFaultIgnored, useSaid, watchError, type Server, type ServerFault } from './data';

/** What is wrong on a server without Ponistra OS, in the shape a machine's faults have: each
 * with what can be done about it and ignoring it, those ignored folded beneath. */
export function ServerFaults({ server }: { server: Server }) {
  const { t } = useI18n();
  if (server.faults.length + server.ignored.length === 0) return null;
  return (
    <section className={card} aria-label={t('computers.urgent')}>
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
      to={fault.kind === 'container' ? `#container-${fault.name}` : undefined}
      since={fault.since}
    >
      <ServerRemedy server={server} kind={fault.kind} name={fault.name} />
      <ServerIgnore server={server} fault={fault.key} ignored={ignored} />
    </FaultLine>
  );
}

/** What can be done about a server's fault of `kind` on what `name` names. */
export function ServerRemedy({
  server,
  kind,
  name,
}: {
  server: number;
  kind: string;
  name: string;
}) {
  if (kind === 'container')
    return (
      <ServerActions
        server={server}
        of="container"
        name={name}
        actions={['start', 'restart', 'logs']}
      />
    );
  if (kind === 'unit')
    return <ServerActions server={server} of="unit" name={name} actions={['logs', 'restart']} />;
  return null;
}

/** Ignores a server's fault by its key, or hears it again. */
export function ServerIgnore({
  server,
  fault,
  ignored,
}: {
  server: number;
  fault: string;
  ignored: boolean;
}) {
  const { t } = useI18n();
  const change = useFaultIgnored(server);
  return (
    <>
      <Button
        disabled={change.isPending}
        onClick={() => change.mutate({ key: fault, ignored: !ignored })}
      >
        {t(ignored ? 'machine.alert.heed' : 'machine.alert.ignore')}
      </Button>
      {change.error && (
        <span role="alert" className="text-sm text-danger">
          {watchError(change.error, t)}
        </span>
      )}
    </>
  );
}
