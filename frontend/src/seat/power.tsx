import { Laptop, Timer } from 'lucide-react';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import type { Lid, Power } from './api';
import { Page, Unread, useAction, useSetting } from './rows';
import { Problem } from '../machines/parts';
import { Picker } from '../dialogs';

const POWER = ['seat', 'power'] as const;

const IDLE = [60, 120, 300, 600, 900, 1800, 3600, 7200, 0];

const LIDS: Lid[] = ['suspend', 'lock', 'ignore'];

export function PowerPage() {
  const { t } = useI18n();
  const power = useSetting<Power>('power');
  return (
    <Page title={t('seat.page.power')}>
      {power.data ? <PowerParts power={power.data} /> : <Unread error={power.error} />}
    </Page>
  );
}

function PowerParts({ power }: { power: Power }) {
  const { t, formatNumber } = useI18n();
  const change = useAction(POWER);
  const after = (seconds: number) => {
    if (!seconds) return t('seat.power.never');
    if (seconds % 3600 === 0) return `${formatNumber(seconds / 3600)} h`;
    return `${formatNumber(Math.round((seconds / 60) * 10) / 10)} min`;
  };
  const options = (current: number, from = 0) =>
    [...new Set([...IDLE, current])]
      .filter((seconds) => !seconds || seconds >= from)
      .sort((a, b) => (a || Infinity) - (b || Infinity))
      .map((seconds) => [seconds, after(seconds)] as const);
  const save = (body: Partial<Power>) => change.mutate({ path: 'power', method: 'PUT', body });
  return (
    <>
      <Headed icon={Timer} heading={t('seat.power.idle')}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Picker
            label={t('seat.power.lockAfter')}
            value={power.lock_after}
            options={options(power.lock_after)}
            disabled={change.isPending}
            onChange={(lock_after) =>
              save(
                power.sleep_after && lock_after > power.sleep_after
                  ? { lock_after, sleep_after: lock_after }
                  : { lock_after },
              )
            }
          />
          <Picker
            label={t('seat.power.sleepAfter')}
            value={power.sleep_after}
            options={options(power.sleep_after, power.lock_after)}
            disabled={change.isPending}
            onChange={(sleep_after) => save({ sleep_after })}
          />
        </div>
      </Headed>
      {power.has_lid && (
        <Headed icon={Laptop} heading={t('seat.power.lid')}>
          <Picker
            label={t('seat.power.lidClosed')}
            value={power.lid}
            options={LIDS.map((lid) => [lid, t(`seat.power.lid.${lid}`)] as const)}
            disabled={change.isPending}
            onChange={(lid) => save({ lid })}
          />
        </Headed>
      )}
      <Problem message={change.message} />
    </>
  );
}
