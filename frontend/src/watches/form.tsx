import { useState, type FormEvent } from 'react';
import { Cancel, Modal, NumberField, Picker } from '../dialogs';
import { useI18n } from '../i18n';
import { same } from '../same';
import { field, primaryButton } from '../styles';
import {
  useChanged,
  useMade,
  watchError,
  type Address,
  type AddressSettings,
  type Job,
  type Opened,
  type Tunnel,
  type TunnelSettings,
  type Watch,
} from './data';

const ADDRESS: AddressSettings = {
  target: '',
  status: 200,
  word: '',
  verified: true,
  every: 60,
  timeout: 48,
  retries: 2,
  slow: 0,
};
const TUNNEL: TunnelSettings = { target: '', every: 30, retries: 2 };
const DAY = 24 * 60;

function settingsOf({ target, status, word, verified, every, timeout, retries, slow }: Address) {
  return { target, status, word, verified, every, timeout, retries, slow };
}

function tunnelOf({ target, every, retries }: Tunnel) {
  return { target, every, retries };
}

/** A new address, tunnel or job, or the settings of one. */
export function WatchDialog({
  watch,
  onDone,
  onClose,
}: {
  watch?: Address | Tunnel | Job;
  onDone: (done: Opened) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [kind, setKind] = useState<'address' | 'tunnel' | 'job'>(watch?.kind ?? 'address');
  const [name, setName] = useState(watch?.name ?? '');
  const [asked, setAsked] = useState(watch?.kind === 'address' ? settingsOf(watch) : ADDRESS);
  const [tunnel, setTunnel] = useState(watch?.kind === 'tunnel' ? tunnelOf(watch) : TUNNEL);
  const [minutes, setMinutes] = useState(watch?.kind === 'job' ? watch.silence / 60 : 10);
  const made = useMade();
  const changed = useChanged();
  const failure = made.error ?? changed.error;
  const set = (given: Partial<AddressSettings>) => setAsked((before) => ({ ...before, ...given }));
  const tcp = asked.target.trim().startsWith('tcp:');
  const dig = (given: Partial<TunnelSettings>) => setTunnel((before) => ({ ...before, ...given }));
  const settings =
    kind === 'address' ? asked : kind === 'tunnel' ? tunnel : { silence: Math.round(minutes * 60) };
  const before =
    watch?.kind === 'address'
      ? settingsOf(watch)
      : watch?.kind === 'tunnel'
        ? tunnelOf(watch)
        : { silence: watch?.silence };
  const unchanged = watch ? name === watch.name && same(settings, before) : !name.trim();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const given = { name, ...settings };
    if (watch) changed.mutate({ id: watch.id, ...given }, { onSuccess: onDone });
    else made.mutate({ kind, ...given }, { onSuccess: onDone });
  };
  return (
    <Modal heading={watch ? watch.name : t('watches.new')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        {!watch && (
          <Picker
            label={t('watches.kind')}
            value={kind}
            options={[
              ['address', t('watches.kind.address')],
              ['tunnel', t('watches.kind.tunnel')],
              ['job', t('watches.kind.job')],
            ]}
            onChange={setKind}
          />
        )}
        <NameField value={name} change={setName} />
        {kind === 'job' ? (
          <NumberField
            label={t('watches.silence')}
            value={minutes}
            min={1}
            max={31 * DAY}
            step={1}
            onChange={setMinutes}
          />
        ) : kind === 'tunnel' ? (
          <>
            <label className="flex flex-col gap-1 text-sm">
              {t('watches.tunnel')}
              <input
                required
                maxLength={2000}
                value={tunnel.target}
                onChange={(event) => dig({ target: event.target.value })}
                className={field}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <NumberField
                label={t('watches.every')}
                value={tunnel.every}
                min={20}
                max={DAY * 60}
                step={1}
                onChange={(every) => dig({ every })}
              />
              <NumberField
                label={t('watches.retries')}
                value={tunnel.retries}
                min={0}
                max={10}
                step={1}
                onChange={(retries) => dig({ retries })}
              />
            </div>
          </>
        ) : (
          <>
            <label className="flex flex-col gap-1 text-sm">
              {t('watches.target')}
              <input
                required
                maxLength={2000}
                value={asked.target}
                placeholder="https://example.com / tcp://example.com:22"
                onChange={(event) => set({ target: event.target.value })}
                className={field}
              />
            </label>
            {!tcp && (
              <div className="grid gap-3 sm:grid-cols-2">
                <NumberField
                  label={t('watches.status')}
                  value={asked.status}
                  min={100}
                  max={599}
                  step={1}
                  onChange={(status) => set({ status })}
                />
                <label className="flex flex-col gap-1 text-sm">
                  {t('watches.word')}
                  <input
                    maxLength={200}
                    value={asked.word}
                    onChange={(event) => set({ word: event.target.value })}
                    className={field}
                  />
                </label>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-3">
              <NumberField
                label={t('watches.every')}
                value={asked.every}
                min={20}
                max={DAY * 60}
                step={1}
                onChange={(every) => set({ every, timeout: Math.min(asked.timeout, every) })}
              />
              <NumberField
                label={t('watches.timeout')}
                value={asked.timeout}
                min={1}
                max={Math.min(300, asked.every)}
                step={1}
                onChange={(timeout) => set({ timeout })}
              />
              <NumberField
                label={t('watches.retries')}
                value={asked.retries}
                min={0}
                max={10}
                step={1}
                onChange={(retries) => set({ retries })}
              />
            </div>
            <NumberField
              label={t('watches.slow')}
              value={asked.slow}
              min={0}
              max={300_000}
              step={1}
              onChange={(slow) => set({ slow })}
            />
            {asked.target.trim().startsWith('https:') && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={asked.verified}
                  onChange={(event) => set({ verified: event.target.checked })}
                />
                {t('watches.verified')}
              </label>
            )}
          </>
        )}
        <Submit
          failure={failure}
          disabled={made.isPending || changed.isPending || unchanged}
          added={!watch}
        />
      </form>
    </Modal>
  );
}

export function NameField({ value, change }: { value: string; change: (name: string) => void }) {
  const { t } = useI18n();
  return (
    <label className="flex flex-col gap-1 text-sm">
      {t('tree.name')}
      <input
        required
        maxLength={100}
        value={value}
        onChange={(event) => change(event.target.value)}
        className={field}
      />
    </label>
  );
}

export function Submit({
  failure,
  disabled,
  added,
}: {
  failure: Error | null;
  disabled: boolean;
  added: boolean;
}) {
  const { t } = useI18n();
  return (
    <>
      {failure && (
        <p role="alert" className="text-sm text-danger">
          {watchError(failure, t)}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Cancel />
        <button type="submit" disabled={disabled} className={primaryButton}>
          {t(added ? 'watches.add' : 'tree.save')}
        </button>
      </div>
    </>
  );
}

/** A server's only setting here is its name. */
export function RenameDialog({ watch, onClose }: { watch: Watch; onClose: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState(watch.name);
  const changed = useChanged();
  return (
    <Modal heading={t('watches.edit')} onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          changed.mutate({ id: watch.id, name }, { onSuccess: onClose });
        }}
      >
        <NameField value={name} change={setName} />
        <Submit
          failure={changed.error}
          disabled={changed.isPending || !name.trim() || name === watch.name}
          added={false}
        />
      </form>
    </Modal>
  );
}
