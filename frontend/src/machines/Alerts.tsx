import { useI18n } from '../i18n';
import { useAlerts, type Alert } from './api';
import { UpdatesOn } from './GuestSettings';
import { card, Failure, Pill, useFormats } from './parts';

/** What needs the machine's manager now; nothing while nothing does. */
export function Alerts() {
  const { t } = useI18n();
  const alerts = useAlerts();
  if (!alerts.data) return <Failure error={alerts.error} />;
  const raised = alerts.data
    .filter((alert) => !alert.cleared_at)
    .sort(
      (a, b) =>
        Number(b.severity === 'critical') - Number(a.severity === 'critical') ||
        b.raised_at.localeCompare(a.raised_at),
    );
  if (raised.length === 0) return null;
  return (
    <section className={card} aria-label={t('machine.alerts')}>
      <h2 className="text-base font-semibold">{t('machine.alerts')}</h2>
      <ul className="flex flex-col gap-2">
        {raised.map((alert) => (
          <AlertRow key={alert.id} alert={alert} />
        ))}
      </ul>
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
            <AlertRow key={`${alert.id}-${alert.raised_at}`} alert={alert} />
          ))}
        </ul>
      </details>
    </section>
  );
}

function AlertRow({ alert }: { alert: Alert }) {
  const { t } = useI18n();
  const format = useFormats();
  return (
    <li className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
      <Pill tone={alert.cleared_at ? 'quiet' : alert.severity === 'critical' ? 'bad' : 'quiet'}>
        {t(`machine.alert.${alert.severity}`)}
      </Pill>
      <span className={alert.cleared_at ? 'text-muted' : ''}>{alert.text}</span>
      <span className="text-xs text-muted">
        {format.date(alert.raised_at)}
        {alert.cleared_at && ` – ${format.date(alert.cleared_at)}`}
      </span>
      {alert.kind === 'guest-updates' && !alert.cleared_at && <UpdatesOn guest={alert.subject} />}
    </li>
  );
}
