import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import { useI18n } from '../i18n';
import { useAlerts } from './api';
import { Fault, ignoredIn, Place, placeOf } from './Fault';
import { card, Failure } from './parts';
import { useSlots } from './slots';

/** What needs the machine's manager now, or of it what is settled on the page `at`; nothing while
 * nothing does. What its managers ignore stays folded under the rest, on the overview alone. */
export function Alerts({ at }: { at?: string }) {
  const { t } = useI18n();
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
    <section className={card} aria-label={t('machine.alerts')}>
      {at === undefined && <h2 className="text-base font-semibold">{t('machine.alerts')}</h2>}
      {heard.length > 0 && (
        <ul className="flex flex-col gap-2">
          {heard.map((alert) => (
            <Fault key={alert.id} alert={alert} />
          ))}
        </ul>
      )}
      {ignored.length > 0 && (
        <details className="text-sm">
          <summary className="text-muted">
            {t('machine.alerts.ignored')} ({ignored.length})
          </summary>
          <ul className="mt-2 flex flex-col gap-2">
            {ignored.map((alert) => (
              <Fault key={alert.id} alert={alert} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

/** What stopped needing the machine's manager in the last 30 days. */
export function ClearedAlerts() {
  const { t } = useI18n();
  const alerts = useAlerts();
  const cleared = (alerts.data ?? [])
    .filter((alert) => alert.cleared_at)
    .sort((a, b) => b.cleared_at!.localeCompare(a.cleared_at!));
  if (cleared.length === 0) return null;
  return (
    <section aria-label={t('machine.alerts')} className={card}>
      <details className="text-sm">
        <summary className="text-muted">
          <span className="text-base font-semibold text-ink">{t('machine.alerts')}</span> ·{' '}
          {t('machine.alerts.cleared')} ({cleared.length})
        </summary>
        <ul className="mt-2 flex flex-col gap-2">
          {cleared.map((alert) => (
            <Fault key={`${alert.id}-${alert.raised_at}`} alert={alert} />
          ))}
        </ul>
      </details>
    </section>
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
        <div className="flex flex-col gap-4">
          <Alerts at={at} />
          {children}
        </div>
      ) : (
        children
      )}
    </Place>
  );
}
