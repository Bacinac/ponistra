import { useState } from 'react';
import { ConfirmDialog } from '../dialogs';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { button } from '../styles';
import { ClearedAlerts } from './Alerts';
import {
  MachineError,
  useAgent,
  useHealth,
  useMachine,
  useMachineWrite,
  type Machine,
} from './api';
import { Image } from './Image';
import { Interfaces } from './Interfaces';
import { Fact, Facts, Failure, HealthPill, Loaded, useFormats } from './parts';
import { Ponistra, RenameMachine } from './Ponistra';
import { Sensors } from './Sensors';
import { useSlots } from './slots';
import { Tasks } from './Tasks';

/** The machine itself: what it is, its image, its link to Ponistra and what was done on it. A
 * desktop, which has no page of its network, shows its interfaces here. What Ponistra adds stands
 * also while the machine does not answer, as its recovery key is needed just then. */
export function System() {
  const { t } = useI18n();
  const machine = useMachine();
  const { system } = useSlots();
  return (
    <div className="flex flex-col gap-6">
      <Loaded query={machine}>
        {(data) => (
          <>
            <MachinePart machine={data} />
            <Sensors />
            {data.os.variant !== 'base' && (
              <Headed heading={t('machine.page.network')}>
                <Interfaces />
              </Headed>
            )}
            <Image />
            <Ponistra />
            <ClearedAlerts />
            <Tasks />
          </>
        )}
      </Loaded>
      {system}
    </div>
  );
}

function MachinePart({ machine }: { machine: Machine }) {
  const { t } = useI18n();
  const format = useFormats();
  const agent = useAgent();
  const health = useHealth();
  const [renaming, setRenaming] = useState(false);
  const [asking, setAsking] = useState(false);
  const { restart: slot } = useSlots();
  const restart = useMachineWrite((api, _booted: string) =>
    api.send('POST', '/v1/machine/restart'),
  );
  // Over once the machine says it started at another time than it was asked at.
  const restarting = restart.isSuccess && restart.variables === machine.booted_at;
  const refused =
    restart.error instanceof MachineError && restart.error.status === 404
      ? new Error(t('machine.restart.unsupported'))
      : restart.error;
  const { os, hardware, security } = machine;
  const secureBoot =
    security.secure_boot === null
      ? 'machine.secureBoot.legacy'
      : security.secure_boot
        ? 'machine.secureBoot.on'
        : 'machine.secureBoot.off';
  return (
    <Headed
      heading={t('machine.machine')}
      action={
        <div className="flex flex-wrap gap-2">
          {os.variant === 'base' && (
            <button
              type="button"
              className={button}
              disabled={restart.isPending || restarting}
              onClick={() => setAsking(true)}
            >
              {t('machine.restart')}
            </button>
          )}
          <button type="button" className={button} onClick={() => setRenaming(true)}>
            {t('machine.rename')}
          </button>
        </div>
      }
    >
      {asking && (
        <ConfirmDialog
          heading={`${t('machine.restart')}: ${machine.hostname}`}
          confirmLabel={t('machine.restart.confirm')}
          onConfirm={() => restart.mutate(machine.booted_at)}
          onClose={() => setAsking(false)}
        >
          {t('machine.restart.text')}
          {slot}
        </ConfirmDialog>
      )}
      {restarting && (
        <p role="status" className="text-sm">
          {t('machine.restart.started')}
        </p>
      )}
      <Failure error={refused} />
      {renaming && <RenameMachine current={machine.hostname} onClose={() => setRenaming(false)} />}
      <Facts>
        <Fact label="machine.health">
          {health.data ? (
            <HealthPill state={health.data.state} />
          ) : (
            <Failure error={health.error} />
          )}
        </Fact>
        <Fact label="machine.hostname">{machine.hostname}</Fact>
        <Fact label="machine.os">
          {os.name} {os.version} · {t(`machine.variant.${os.variant}`)}
        </Fact>
        <Fact label="machine.image">{os.image}</Fact>
        <Fact label="machine.kernel">{os.kernel}</Fact>
        <Fact label="machine.agent">{agent.data?.version ?? <Failure error={agent.error} />}</Fact>
        <Fact label="machine.bootedAt">{format.date(machine.booted_at)}</Fact>
        <Fact label="machine.hardware">
          {[hardware.vendor, hardware.product, hardware.version].filter(Boolean).join(' ')}
        </Fact>
        {hardware.serial && <Fact label="machine.serial">{hardware.serial}</Fact>}
        <Fact label="machine.cpu">
          {hardware.cpu} · {format.number(hardware.cpus)} {t('machine.cores')}
        </Fact>
        <Fact label="machine.memory">{format.space(hardware.memory)}</Fact>
        <Fact label="machine.secureBoot">{t(secureBoot)}</Fact>
        <Fact label="machine.tpm">{security.tpm || t('machine.tpm.none')}</Fact>
      </Facts>
    </Headed>
  );
}
