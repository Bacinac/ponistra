import { useI18n } from '../i18n';
import type { RestartReason } from './contract';
import { Problem } from './parts';

/** What the agent holds against a restart, said beside the control before it is pressed; on an
 * agent that does not say, that it must be updated. */
export function RestartReasons({
  reasons,
  outdated,
}: {
  reasons: RestartReason[];
  outdated: boolean;
}) {
  const { t } = useI18n();
  return (
    <>
      {outdated && <Problem message={t('machine.pair.peer.outdated')} />}
      {reasons.map((each) => (
        <Problem key={each.text} message={each.text} />
      ))}
    </>
  );
}

/** The same in the question a forced restart or update asks, each with what follows from it. */
export function RestartForced({ reasons }: { reasons: RestartReason[] }) {
  const { t } = useI18n();
  return (
    <>
      {reasons.map(
        (each) =>
          each.kind !== 'busy' && (
            <span key={each.text} className="mt-2 block text-danger">
              {each.text}. {t(`machine.restart.forced.${each.kind}`)}
            </span>
          ),
      )}
    </>
  );
}
