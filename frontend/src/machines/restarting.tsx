import { RotateCw } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../controls';
import { ConfirmDialog } from '../dialogs';
import { useI18n } from '../i18n';
import { MenuItem } from '../menu';
import { MachineError, useMachineWrite, useRestartReasons } from './api';
import type { Machine } from './contract';
import { Failure } from './parts';
import { RestartForced, RestartReasons } from './Restart';
import { useSlots } from './slots';

/** The restart of the server in two parts, so that each stands where its place has room: its
 * button or a menu's item, and the question it asks with what came of it. */
export function useRestart(machine: Machine) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  const { restart: slot } = useSlots();
  const base = machine.os.variant === 'base';
  const { reasons, outdated } = useRestartReasons(base);
  const busy = reasons.some((each) => each.kind === 'busy');
  // What is left once nothing runs gives way to a person the dialog warned.
  const force = reasons.length > 0;
  const restart = useMachineWrite<string>((api) =>
    api.send('POST', '/v1/machine/restart', force ? { force } : undefined),
  );
  // Over once the machine says it started at another time than it was asked at.
  const restarting = restart.isSuccess && restart.variables === machine.booted_at;
  const refused =
    restart.error instanceof MachineError && restart.error.status === 404
      ? new Error(t('machine.restart.unsupported'))
      : restart.error;
  const disabled = restart.isPending || restarting || busy;
  return {
    button: base && (
      <Button disabled={disabled} onClick={() => setAsking(true)}>
        {t('machine.restart')}
      </Button>
    ),
    item: base && (
      <MenuItem
        key="restart"
        icon={RotateCw}
        label={t('machine.restart')}
        disabled={disabled}
        onSelect={() => setAsking(true)}
      />
    ),
    said: (
      <>
        {asking && (
          <ConfirmDialog
            heading={`${t('machine.restart')}: ${machine.hostname}`}
            confirmLabel={t('machine.restart.confirm')}
            onConfirm={() => restart.mutate(machine.booted_at)}
            onClose={() => setAsking(false)}
          >
            {t('machine.restart.text')}
            {slot}
            <RestartForced reasons={reasons} />
          </ConfirmDialog>
        )}
        {restarting && (
          <p role="status" className="text-sm">
            {t('machine.restart.started')}
          </p>
        )}
        <RestartReasons reasons={reasons} outdated={outdated} />
        <Failure error={refused} />
      </>
    ),
  };
}
