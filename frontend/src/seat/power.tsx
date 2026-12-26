import { BatteryCharging, Keyboard, Laptop, Timer } from 'lucide-react';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import type { Lid, Power } from '../machines/contract';
import { Page, Unread } from './rows';
import { useAction, useSetting } from './seatData';
import { Problem } from '../machines/parts';
import { Picker } from '../dialogs';

const POWER = ['seat', 'power'] as const;

const IDLE = [60, 120, 300, 600, 900, 1800, 3600, 7200, 0];

const LIDS: Lid[] = ['suspend', 'lock', 'ignore'];

const CHARGE_TYPES = [
  'standard',
  'long_life',
  'fast',
  'adaptive',
  'custom',
  'trickle',
  'bypass',
] as const;
type ChargeType = (typeof CHARGE_TYPES)[number];
const knownChargeType = (type: string): type is ChargeType =>
  (CHARGE_TYPES as readonly string[]).includes(type);

const CHARGE_ENDS = [50, 60, 70, 75, 80, 85, 90, 95, 100];
const CHARGE_STARTS = [30, 40, 50, 60, 70, 75, 80, 85, 90, 95];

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
      <Battery power={power} disabled={change.isPending} save={save} />
      {power.keyboard_light_max > 0 && (
        <Headed icon={Keyboard} heading={t('seat.power.keyboard')}>
          <Picker
            label={t('seat.power.keyboardLight')}
            value={power.keyboard_light}
            options={Array.from(
              { length: power.keyboard_light_max + 1 },
              (_, level) =>
                [
                  level,
                  level === 0
                    ? t('seat.power.off')
                    : power.keyboard_light_max === 1
                      ? t('seat.power.on')
                      : `${formatNumber(Math.round((level / power.keyboard_light_max) * 100))} %`,
                ] as const,
            )}
            disabled={change.isPending}
            onChange={(keyboard_light) => save({ keyboard_light })}
          />
        </Headed>
      )}
      <Problem message={change.message} />
    </>
  );
}

function Battery({
  power,
  disabled,
  save,
}: {
  power: Power;
  disabled: boolean;
  save: (body: Partial<Power>) => void;
}) {
  const { t, formatNumber } = useI18n();
  const types = power.charge_types ?? [];
  const { charge_start: start, charge_end: end } = power;
  if (types.length < 2 && end === null) return null;
  const percent = (values: number[], current: number) =>
    [...new Set([...values, current])]
      .sort((a, b) => a - b)
      .map((value) => [value, `${formatNumber(value)} %`] as const);
  return (
    <Headed icon={BatteryCharging} heading={t('seat.power.battery')}>
      <div className="grid gap-3 sm:grid-cols-2">
        {types.length > 1 && (
          <Picker
            label={t('seat.power.charging')}
            value={power.charge_type}
            options={types.map(
              (type) =>
                [type, knownChargeType(type) ? t(`seat.power.charge.${type}`) : type] as const,
            )}
            disabled={disabled}
            onChange={(charge_type) => save({ charge_type })}
          />
        )}
        {end !== null && (
          <Picker
            label={t('seat.power.chargeEnd')}
            value={end}
            options={percent(
              CHARGE_ENDS.filter((value) => start === null || value > start),
              end,
            )}
            disabled={disabled}
            onChange={(charge_end) => save({ charge_end })}
          />
        )}
        {end !== null && start !== null && (
          <Picker
            label={t('seat.power.chargeStart')}
            value={start}
            options={percent(
              CHARGE_STARTS.filter((value) => value < end),
              start,
            )}
            disabled={disabled}
            onChange={(charge_start) => save({ charge_start })}
          />
        )}
      </div>
    </Headed>
  );
}
