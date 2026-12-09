import { useState, type FormEvent } from 'react';
import { Cancel, Labelled, Modal, Picker } from '../dialogs';
import { useI18n } from '../i18n';
import { button, dangerButton, field, primaryButton } from '../styles';
import {
  GROUPS,
  guestPath,
  MachineError,
  unsupported,
  useGuestUpdates,
  useMachineWrite,
  useTasks,
  type Guest,
  type GuestSettingsChange,
  type GuestUpdates,
  type RecipeGroup,
} from './api';
import { Failure } from './parts';
import { changeOf, draftOf, ResourceFields } from './Resources';

const LONGEST = 2000;

/** What a guest may take and where it stands. What a running virtual machine cannot take while it
 * runs the agent refuses with its reason, and the button then saves over a restart. */
export function GuestSettings({ guest, onClose }: { guest: Guest; onClose: () => void }) {
  const { t } = useI18n();
  const held = draftOf(guest.resources);
  const [draft, setDraft] = useState(held);
  const [autostart, setAutostart] = useState(guest.autostart);
  const [group, setGroup] = useState<RecipeGroup | ''>(guest.group ?? '');
  const [description, setDescription] = useState(guest.description);
  const save = useMachineWrite(
    (api, body: GuestSettingsChange) => api.send('PUT', guestPath(guest.name), body),
    onClose,
  );
  const resources = changeOf(held, draft);
  const refused =
    guest.kind === 'vm' &&
    guest.status !== 'Stopped' &&
    save.error instanceof MachineError &&
    save.error.status === 409;
  const restart = refused && resources !== null;
  const body: GuestSettingsChange = {
    ...(resources && { resources }),
    ...(autostart !== guest.autostart && { autostart }),
    ...(group !== (guest.group ?? '') && { group }),
    ...(description !== guest.description && { description }),
    ...(restart && { restart }),
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate(body);
  };
  return (
    <Modal heading={`${t('machine.guest.settings')}: ${guest.name}`} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <ResourceFields kind={guest.kind} held={held} draft={draft} set={setDraft} />
        <Picker
          label={t('machine.guest.group')}
          value={group}
          options={[
            ['', t('machine.guest.group.recipe')],
            ...GROUPS.map((each) => [each, t(`machine.recipes.${each}`)] as const),
          ]}
          onChange={setGroup}
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={autostart}
            onChange={(event) => setAutostart(event.target.checked)}
          />
          {t('machine.guest.autostart')}
        </label>
        <Labelled label={t('machine.guest.description')}>
          {(id) => (
            <textarea
              id={id}
              rows={4}
              maxLength={LONGEST}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className={field}
            />
          )}
        </Labelled>
        <Failure error={save.error} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <button
            type="submit"
            className={restart ? dangerButton : primaryButton}
            disabled={save.isPending || Object.keys(body).length === 0}
          >
            {t(restart ? 'machine.guest.saveRestart' : 'tree.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

const WORK = 'guest.updates';

/** A guest's own security updates and their switch. Installing them can outlast the time Ponistra
 * waits for an answer, so the machine's task tells how that went. */
function useUpdatesSwitch(guest: string) {
  const last = useTasks(guest).data?.find((task) => task.action === WORK);
  const working = last?.status === 'running';
  const updates = useGuestUpdates(guest, !working);
  const change = useMachineWrite((api, unattended: boolean) =>
    api.send<GuestUpdates>('PUT', `${guestPath(guest)}/updates`, { unattended }),
  );
  const outlasted = change.error instanceof MachineError && change.error.status === 504;
  return {
    updates,
    busy: working || change.isPending,
    set: change.mutate,
    error: !outlasted ? change.error : last?.error ? new Error(last.error) : null,
  };
}

/** Beside the alert of a guest that does not install its security updates itself. */
export function UpdatesOn({ guest }: { guest: string }) {
  const { t } = useI18n();
  const { updates, busy, set, error } = useUpdatesSwitch(guest);
  if (updates.data?.unattended !== false) return null;
  return (
    <>
      <button type="button" className={button} disabled={busy} onClick={() => set(true)}>
        {t(busy ? 'machine.guest.updates.changing' : 'machine.guest.updates.on')}
      </button>
      <Failure error={error} />
    </>
  );
}

/** Among a guest's details; one that cannot be asked, as while it is stopped, says why. */
export function UpdatesState({ guest }: { guest: string }) {
  const { t } = useI18n();
  const { updates, busy, set, error } = useUpdatesSwitch(guest);
  if (updates.error)
    return unsupported(updates.error) ? t('machine.unsupported') : updates.error.message;
  if (!updates.data) return '—';
  const { unattended } = updates.data;
  return (
    <span className="flex flex-wrap items-center gap-2">
      {t(unattended ? 'machine.yes' : 'machine.no')}
      <button type="button" className={button} disabled={busy} onClick={() => set(!unattended)}>
        {t(
          busy
            ? 'machine.guest.updates.changing'
            : unattended
              ? 'machine.guest.updates.off'
              : 'machine.guest.updates.on',
        )}
      </button>
      <Failure error={error} />
    </span>
  );
}
