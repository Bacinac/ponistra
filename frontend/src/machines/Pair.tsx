import { useEffect, useState } from 'react';
import { Button, Status, type State } from '../controls';
import { ConfirmDialog } from '../dialogs';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { unsupported, useMachineWrite, usePair } from './api';
import type { PairState } from './contract';
import { Fact, Facts, Failure, Problem } from './parts';

const STATES: Record<Exclude<PairState['role'], 'off'>, State> = {
  active: 'ok',
  standby: 'off',
  fenced: 'critical',
};

// An order asks the peer for five looks at most; after that the side's reason says how it went.
const ASKING = 30_000;

/** A router's side of its pair. The addresses come to a side that stands by only on an order,
 * given here; a machine without a pair shows nothing. */
export function Pair() {
  const { t } = useI18n();
  const [confirming, setConfirming] = useState(false);
  const [asked, setAsked] = useState(false);
  const take = useMachineWrite(
    (api) => api.send<PairState>('POST', '/v1/pair/take'),
    () => setAsked(true),
  );
  useEffect(() => {
    if (!asked) return;
    const timer = setTimeout(() => setAsked(false), ASKING);
    return () => clearTimeout(timer);
  }, [asked]);
  const pair = usePair(asked);
  const state = pair.data;
  if (!state) return unsupported(pair.error) ? null : <Failure error={pair.error} />;
  if (state.role === 'off') return null;
  const asking = take.isPending || (asked && state.role !== 'active');
  const ready = state.role !== 'active' && state.lan && state.wan;
  const paired = state.role === 'active' && !!state.config?.peer?.length;
  return (
    <Headed
      heading={t('machine.pair')}
      action={
        ready && (
          <Button disabled={asking} onClick={() => setConfirming(true)}>
            {t('machine.pair.take')}
          </Button>
        )
      }
    >
      <Facts>
        <Fact label="machine.pair.role">
          <Status
            state={STATES[state.role]}
            label={[t(`machine.pair.role.${state.role}`), state.reason].filter(Boolean).join(': ')}
          />
        </Fact>
        {state.token_holder && (
          <Fact label="machine.pair.holder">
            <span className="font-mono text-xs">{state.token_holder}</span>
          </Fact>
        )}
        {paired && state.peer_ready !== undefined && (
          <Fact label="machine.pair.peer">
            <Status
              state={state.peer_ready ? 'ok' : 'critical'}
              label={[
                t(state.peer_ready ? 'machine.pair.peer.ready' : 'machine.pair.peer.notReady'),
                !state.peer_ready && state.peer_reason,
              ]
                .filter(Boolean)
                .join(': ')}
            />
          </Fact>
        )}
        <Fact label="machine.addresses">
          <span className="flex flex-wrap gap-x-3 font-mono text-xs">
            {state.addresses?.map((each) => (
              <span key={each.address} className={each.held ? undefined : 'text-muted'}>
                {each.address}
                {each.elsewhere && ` → ${each.elsewhere}`}
              </span>
            )) ?? '—'}
          </span>
        </Fact>
      </Facts>
      {[...(state.addresses ?? []).map((each) => each.error), ...(state.errors ?? [])].map(
        (error) => error && <Problem key={error} message={error} />,
      )}
      {paired && state.peer_ready === undefined && (
        <Problem message={t('machine.pair.peer.outdated')} />
      )}
      <Problem
        message={
          unsupported(take.error) ? t('machine.pair.outdated') : (take.error?.message ?? null)
        }
      />
      {confirming && (
        <ConfirmDialog
          heading={t('machine.pair.takeHeading')}
          confirmLabel={t('machine.pair.take')}
          onConfirm={() => take.mutate(undefined)}
          onClose={() => setConfirming(false)}
        >
          {t('machine.pair.takeText')}
        </ConfirmDialog>
      )}
    </Headed>
  );
}
