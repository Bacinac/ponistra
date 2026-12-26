import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import { Folded, Headed } from '../headed';
import { useI18n } from '../i18n';
import { useAlerts } from './api';
import { Fault } from './Fault';
import { ignoredIn, Place, placeOf } from './faults';
import { Failure } from './parts';
import { useFormats } from './words';
import { useSlots } from './slots';

/** What needs the machine's manager now, or of it what is settled on the page `at`; nothing while
 * nothing does. What its managers ignore stays folded under the rest, on the overview alone. */
export function Alerts({ at }: { at?: string }) {
  const { t } = useI18n();
  const format = useFormats();
  const alerts = useAlerts();
  const { ignoring } = useSlots();
  if (!alerts.data) return <Failure error={alerts.error} />;
  const raised = alerts.data
    .filter(
      (alert) => !alert.cleared_at && (at === undefined || placeOf(alert).split('?')[0] === at),
    )
    .sort(
      (a, b) =>
        Number(b.severity === 'critical') - Number(a.severity === 'critical') ||
        b.raised_at.localeCompare(a.raised_at),
    );
  const heard = raised.filter((alert) => !ignoredIn(ignoring, alert));
  const ignored = at === undefined ? raised.filter((alert) => ignoredIn(ignoring, alert)) : [];
  if (heard.length + ignored.length === 0) return null;
  return (
    <Headed heading={t('machine.alerts')}>
      {heard.length > 0 && (
        <ul className="flex flex-col gap-2">
          {heard.map((alert) => (
            <Fault key={alert.id} alert={alert} />
          ))}
        </ul>
      )}
      {ignored.length > 0 && (
        <Folded heading={t('machine.alerts.ignored')} note={format.number(ignored.length)}>
          <ul className="flex flex-col gap-2">
            {ignored.map((alert) => (
              <Fault key={alert.id} alert={alert} />
            ))}
          </ul>
        </Folded>
      )}
    </Headed>
  );
}

/** What stopped needing the machine's manager in the last 30 days. */
export function ClearedAlerts() {
  const { t } = useI18n();
  const format = useFormats();
  const alerts = useAlerts();
  const cleared = (alerts.data ?? [])
    .filter((alert) => alert.cleared_at)
    .sort((a, b) => b.cleared_at!.localeCompare(a.cleared_at!));
  if (cleared.length === 0) return null;
  return (
    <Headed heading={t('machine.alerts')}>
      <Folded heading={t('machine.alerts.cleared')} note={format.number(cleared.length)}>
        <ul className="flex flex-col gap-2">
          {cleared.map((alert) => (
            <Fault key={`${alert.id}-${alert.raised_at}`} alert={alert} />
          ))}
        </ul>
      </Folded>
    </Headed>
  );
}

/** Around every page of a machine, whose root is `base`: the faults settled on the open page stand
 * above it, each with what can be done about it. The overview lists them all itself. */
export function Placed({ base, children }: { base: string; children: ReactNode }) {
  const at = useLocation()
    .pathname.slice(base.length)
    .replace(/^\/+|\/+$/g, '');
  return (
    <Place value={{ base, at }}>
      {at ? (
        <div className="flex flex-col gap-6">
          <Alerts at={at} />
          {children}
        </div>
      ) : (
        children
      )}
    </Place>
  );
}
