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
};
const DAY = 24 * 60;

function settingsOf({ target, status, word, verified, every, timeout, retries }: Address) {
  return { target, status, word, verified, every, timeout, retries };
}

/** A new address or job, or the settings of one. */
export function WatchDialog({
  watch,
  onDone,
  onClose,
}: {
  watch?: Address | Job;
  onDone: (done: Opened) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [kind, setKind] = useState<'address' | 'job'>(watch?.kind ?? 'address');
  const [name, setName] = useState(watch?.name ?? '');
  const [asked, setAsked] = useState(watch?.kind === 'address' ? settingsOf(watch) : ADDRESS);
  const [minutes, setMinutes] = useState(watch?.kind === 'job' ? watch.silence / 60 : 10);
  const made = useMade();
  const changed = useChanged();
  const failure = made.error ?? changed.error;
  const set = (given: Partial<AddressSettings>) => setAsked((before) => ({ ...before, ...given }));
  const tcp = asked.target.trim().startsWith('tcp:');
  const unchanged = watch
    ? name === watch.name &&
      (watch.kind === 'address' ? same(asked, settingsOf(watch)) : minutes === watch.silence / 60)
    : !name.trim();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const given = {
      name,
      ...(kind === 'address' ? asked : { silence: Math.round(minutes * 60) }),
    };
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
