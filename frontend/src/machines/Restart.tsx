import { useState } from 'react';
import { Button } from '../controls';
import { ConfirmDialog } from '../dialogs';
import { useI18n } from '../i18n';
import { MachineError, useMachineWrite, type Machine } from './api';
import { Failure } from './parts';
import { useSlots } from './slots';

/** The restart of the server in two parts, so that each stands where its place has room: the
 * button with the question it asks, and what came of it. */
export function useRestart(machine: Machine) {
  const { t } = useI18n();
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
  return {
    button: machine.os.variant === 'base' && (
      <>
        <Button disabled={restart.isPending || restarting} onClick={() => setAsking(true)}>
          {t('machine.restart')}
        </Button>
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
      </>
    ),
    said: (
      <>
        {restarting && (
          <p role="status" className="text-sm">
            {t('machine.restart.started')}
          </p>
        )}
        <Failure error={refused} />
      </>
    ),
  };
}
