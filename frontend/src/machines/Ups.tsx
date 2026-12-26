import { BatteryCharging, Pencil } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button, IconButton, type State, Status, Tip } from '../controls';
import { Cancel, Modal, NumberField } from '../dialogs';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { unsupported, useMachineWrite, useUps } from './api';
import type { UpsGuestState, UpsRule, UpsState } from './contract';
import { Fact, Facts, Failure, Meter, table } from './parts';
import { useFormats } from './words';

const GUEST_STATES: Record<UpsGuestState, State> = {
  stopping: 'busy',
  stopped: 'stopped',
  failed: 'critical',
  starting: 'busy',
  started: 'running',
  left: 'off',
};

const minutes = (seconds: number) => Math.round((seconds / 60) * 10) / 10;

/** The machine's UPSes, how it shuts down on their battery and the last shutdown; nothing on a
 * machine without one, and an older Ponistra OS says it needs an update. */
export function Ups() {
  const { t } = useI18n();
  const ups = useUps();
  if (ups.error)
    return (
      <Headed heading={t('machine.ups')}>
        {unsupported(ups.error) ? (
          <p role="alert" className="text-sm text-danger">
            {t('machine.ups.outdated')}
          </p>
        ) : (
          <Failure error={ups.error} />
        )}
      </Headed>
    );
  const state = ups.data;
  if (!state || (!state.devices.length && !state.shutdown && !Object.keys(state.errors).length))
    return null;
  return <UpsParts state={state} />;
}

function UpsParts({ state }: { state: UpsState }) {
  const { t } = useI18n();
  const format = useFormats();
  const [editing, setEditing] = useState(false);
  const running = !!state.shutdown && !state.shutdown.returned_at;
  return (
    <>
      <Headed
        heading={t('machine.ups')}
        action={
          <IconButton
            disabled={running}
            onClick={() => setEditing(true)}
            label={t('machine.ups.rule')}
          >
            <Pencil size={16} aria-hidden />
          </IconButton>
        }
      >
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Status
            state={state.power === 'battery' ? 'critical' : state.power === 'none' ? 'off' : 'ok'}
            label={t(`machine.ups.power.${state.power}`)}
          />
          {state.since && <span className="text-muted">{format.date(state.since)}</span>}
        </div>
        {state.devices.length > 0 && !state.cycle && (
          <p role="alert" className="text-sm text-danger">
            {t('machine.ups.noCycle')}
            {state.cycle_reason && `: ${state.cycle_reason}`}
          </p>
        )}
        {state.cycle && state.firmware === 'unknown' && (
          <p role="alert" className="text-sm text-danger">
            {t('machine.ups.firmware')}
          </p>
        )}
        {Object.entries(state.errors).map(([id, error]) => (
          <p key={id} role="alert" className="text-sm text-danger">
            {id}: {error}
          </p>
        ))}
        {state.devices.length > 0 && (
          <table className={table}>
            <thead>
              <tr>
                <th>{t('machine.ups')}</th>
                <th className="w-1/4">{t('machine.ups.charge')}</th>
                <th>{t('machine.ups.runtime')}</th>
                <th>{t('machine.ups.load')}</th>
              </tr>
            </thead>
            <tbody>
              {state.devices.map((device) => (
                <tr key={device.id}>
                  <td>
                    <span className="flex flex-wrap items-center gap-1">
                      {[device.vendor, device.product].filter(Boolean).join(' ') || device.id}
                      <span className="text-xs text-muted">{device.id}</span>
                      {device.charging && (
                        <Tip text={t('machine.ups.charging')}>
                          <BatteryCharging aria-hidden size={14} className="text-muted" />
                        </Tip>
                      )}
                      {(device.low || device.replace_battery || device.overload) && (
                        <Status
                          state="critical"
                          size={14}
                          label={[
                            device.low && t('machine.ups.low'),
                            device.replace_battery && t('machine.ups.replaceBattery'),
                            device.overload && t('machine.ups.overload'),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        />
                      )}
                    </span>
                  </td>
                  <td>
                    {device.charge !== undefined ? (
                      <Meter share={device.charge} label={device.id} kind="charge" />
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="tabular-nums">
                    {device.runtime !== undefined
                      ? `${format.number(minutes(device.runtime))} min`
                      : '—'}
                  </td>
                  <td className="tabular-nums">
                    {device.load !== undefined ? format.percent(device.load) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {state.shutdown && <Shutdown state={state} />}
      </Headed>
      {editing && <RuleDialog rule={state.rule} onClose={() => setEditing(false)} />}
    </>
  );
}

function Shutdown({ state }: { state: UpsState }) {
  const { t } = useI18n();
  const format = useFormats();
  const shutdown = state.shutdown!;
  return (
    <section aria-label={t('machine.ups.shutdown')} className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{t('machine.ups.shutdown')}</h3>
      <Facts>
        <Fact label="machine.ups.shutdown.started">{format.date(shutdown.started_at)}</Fact>
        <Fact label="machine.ups.shutdown.reason">{shutdown.reason}</Fact>
        {shutdown.powered_off_at && (
          <Fact label="machine.ups.shutdown.poweredOff">
            {format.date(shutdown.powered_off_at)}
          </Fact>
        )}
        {shutdown.returned_at && (
          <Fact label="machine.ups.shutdown.returned">{format.date(shutdown.returned_at)}</Fact>
        )}
      </Facts>
      {shutdown.cycle?.error && (
        <p role="alert" className="text-sm text-danger">
          {t('machine.ups.cycleFailed')}: {shutdown.cycle.error}
        </p>
      )}
      {shutdown.guests.length > 0 && (
        <table className={table}>
          <thead>
            <tr>
              <th>{t('machine.ups.shutdown.guest')}</th>
              <th>{t('machine.ups.shutdown.state')}</th>
            </tr>
          </thead>
          <tbody>
            {shutdown.guests.map((guest) => (
              <tr key={guest.name}>
                <td>{guest.name}</td>
                <td>
                  <Status
                    state={GUEST_STATES[guest.state]}
                    label={[t(`machine.ups.guest.${guest.state}`), guest.error]
                      .filter(Boolean)
                      .join(': ')}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** The rule in minutes and percent, as the machine keeps it in seconds. */
function RuleDialog({ rule, onClose }: { rule: UpsRule; onClose: () => void }) {
  const { t } = useI18n();
  const [runtime, setRuntime] = useState(minutes(rule.runtime));
  const [charge, setCharge] = useState(rule.charge);
  const [after, setAfter] = useState(minutes(rule.after));
  const [offDelay, setOffDelay] = useState(minutes(rule.off_delay));
  const [onDelay, setOnDelay] = useState(minutes(rule.on_delay));
  const save = useMachineWrite(
    (api, body: UpsRule) => api.send('PUT', '/v1/ups', body),
    () => onClose(),
  );
  const valid = onDelay > offDelay;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({
      runtime: Math.round(runtime * 60),
      charge,
      after: Math.round(after * 60),
      off_delay: Math.round(offDelay * 60),
      on_delay: Math.round(onDelay * 60),
    });
  };
  return (
    <Modal heading={t('machine.ups.rule')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <NumberField
            label={t('machine.ups.rule.runtime')}
            value={runtime}
            min={1}
            max={60}
            step={1}
            onChange={setRuntime}
          />
          <NumberField
            label={t('machine.ups.rule.charge')}
            value={charge}
            min={5}
            max={90}
            step={1}
            onChange={setCharge}
          />
          <NumberField
            label={t('machine.ups.rule.after')}
            value={after}
            min={0}
            max={1440}
            step={1}
            onChange={setAfter}
          />
          <span />
          <NumberField
            label={t('machine.ups.rule.offDelay')}
            value={offDelay}
            min={0.5}
            max={10}
            step={0.5}
            onChange={setOffDelay}
          />
          <NumberField
            label={t('machine.ups.rule.onDelay')}
            value={onDelay}
            min={0.5}
            max={10}
            step={0.5}
            onChange={setOnDelay}
          />
        </div>
        {!valid && (
          <p role="alert" className="text-sm text-danger">
            {t('machine.ups.rule.delays')}
          </p>
        )}
        <Failure error={save.error} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <Button tone="primary" type="submit" disabled={!valid || save.isPending}>
            {t('machine.ups.rule.save')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
