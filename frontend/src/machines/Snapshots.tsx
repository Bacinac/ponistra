import { Copy, History, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ChoiceList, useChoice, type RowAction } from '../choice';
import { Cancel, ConfirmDialog, Labelled, Modal } from '../dialogs';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { button, field, iconButton, primaryButton } from '../styles';
import {
  GUEST_NAME,
  snapshotPath,
  guestPath,
  useMachineWrite,
  useSnapshots,
  type Guest,
  type Snapshot,
} from './api';
import { Failure, Loaded, table, useFormats } from './parts';

type Asked = { snapshot: Snapshot; what: 'restore' | 'copy' } | { snapshots: Snapshot[] };

/** `files` is false for another account's guest, whose snapshots' files open only for its owner. */
export function Snapshots({ guest, files }: { guest: Guest; files: boolean }) {
  const { t, formatNumber } = useI18n();
  const format = useFormats();
  const snapshots = useSnapshots(guest.name);
  const sorted = [...(snapshots.data ?? [])].sort((a, b) =>
    b.created_at.localeCompare(a.created_at),
  );
  const choice = useChoice(sorted.map((snapshot) => snapshot.name));
  const [making, setMaking] = useState(false);
  const [asked, setAsked] = useState<Asked | null>(null);
  const navigate = useNavigate();
  const restore = useMachineWrite((api, snapshot: string) =>
    api.send('POST', `${snapshotPath(guest.name, snapshot)}/restore`),
  );
  const remove = useMachineWrite(
    async (api, gone: Snapshot[]) => {
      // One after another: the guest's storage takes one change of its snapshots at a time.
      for (const snapshot of gone)
        await api.send('DELETE', snapshotPath(guest.name, snapshot.name));
    },
    () => choice.choose([]),
  );
  const actionsOf = (on: Snapshot[]): RowAction[] => [
    {
      icon: History,
      label: t('machine.snapshot.restore'),
      disabled: on.length !== 1 || restore.isPending,
      onSelect: () => setAsked({ snapshot: on[0], what: 'restore' }),
    },
    {
      icon: Copy,
      label: t('machine.snapshot.copy'),
      disabled: on.length !== 1,
      onSelect: () => setAsked({ snapshot: on[0], what: 'copy' }),
    },
    {
      icon: Trash2,
      label: t('machine.snapshot.delete'),
      disabled: remove.isPending,
      onSelect: () => setAsked({ snapshots: on }),
    },
  ];
  return (
    <Headed
      heading={t('machine.snapshots')}
      action={
        <button type="button" className={button} onClick={() => setMaking(true)}>
          {t('machine.snapshot.new')}
        </button>
      }
    >
      {restore.isPending && (
        <p role="status" className="text-sm text-muted">
          {t('machine.snapshot.restoring')}
        </p>
      )}
      <Failure error={restore.error} />
      <Failure error={remove.error} />
      <Loaded query={snapshots}>
        {(data) =>
          data.length === 0 ? (
            <p className="text-sm text-muted">{t('machine.snapshots.none')}</p>
          ) : (
            <div className="overflow-x-auto">
              <ChoiceList
                items={sorted}
                idOf={(snapshot) => snapshot.name}
                choice={choice}
                label={t('machine.snapshots')}
                shape="table"
                className={table}
                head={
                  <>
                    <th>{t('machine.snapshot')}</th>
                    <th>{t('machine.snapshot.createdAt')}</th>
                    <th>{t('machine.snapshot.expiresAt')}</th>
                    <th>{t('machine.size')}</th>
                    <th>
                      <span className="sr-only">{t('machine.actions')}</span>
                    </th>
                  </>
                }
                actions={actionsOf}
                onRemove={(chosen) => setAsked({ snapshots: chosen })}
              >
                {(snapshot, { opener, choosing }) => (
                  <>
                    <td>
                      {guest.kind === 'lxc' && files ? (
                        <Link
                          {...opener}
                          to={`snapshots/${encodeURIComponent(snapshot.name)}`}
                          className="text-link hover:underline"
                        >
                          {snapshot.name}
                        </Link>
                      ) : (
                        <span {...opener} tabIndex={0}>
                          {snapshot.name}
                        </span>
                      )}
                      {snapshot.stateful && (
                        <span className="ml-2 text-xs text-muted">
                          {t('machine.snapshot.stateful')}
                        </span>
                      )}
                    </td>
                    <td>{format.date(snapshot.created_at)}</td>
                    <td>{format.date(snapshot.expires_at)}</td>
                    <td className="tabular-nums">{format.space(snapshot.size)}</td>
                    <td>
                      {!choosing && (
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            className={iconButton}
                            disabled={restore.isPending}
                            onClick={() => setAsked({ snapshot, what: 'restore' })}
                          >
                            {t('machine.snapshot.restore')}
                          </button>
                          <button
                            type="button"
                            className={iconButton}
                            onClick={() => setAsked({ snapshot, what: 'copy' })}
                          >
                            {t('machine.snapshot.copy')}
                          </button>
                          <button
                            type="button"
                            className={iconButton}
                            disabled={remove.isPending}
                            onClick={() => setAsked({ snapshots: [snapshot] })}
                          >
                            {t('machine.snapshot.delete')}
                          </button>
                        </div>
                      )}
                    </td>
                  </>
                )}
              </ChoiceList>
            </div>
          )
        }
      </Loaded>
      {making && <NewSnapshot guest={guest.name} onClose={() => setMaking(false)} />}
      {asked && 'what' in asked && asked.what === 'restore' && (
        <ConfirmDialog
          heading={t('machine.snapshot.restoreHeading')}
          confirmLabel={t('machine.snapshot.restore')}
          onConfirm={() => restore.mutate(asked.snapshot.name)}
          onClose={() => setAsked(null)}
        >
          {t('machine.snapshot.restoreText')
            .replace('{guest}', guest.name)
            .replace('{snapshot}', asked.snapshot.name)}
        </ConfirmDialog>
      )}
      {asked && 'snapshots' in asked && (
        <ConfirmDialog
          heading={t('machine.snapshot.deleteHeading')}
          confirmLabel={t('machine.snapshot.delete')}
          onConfirm={() => remove.mutate(asked.snapshots)}
          onClose={() => setAsked(null)}
        >
          {asked.snapshots.length === 1
            ? t('machine.snapshot.deleteText').replace('{snapshot}', asked.snapshots[0].name)
            : `${t('explorer.selected')}: ${formatNumber(asked.snapshots.length)}. ${t('machine.snapshot.deleteMany')}`}
        </ConfirmDialog>
      )}
      {asked && 'what' in asked && asked.what === 'copy' && (
        <CopySnapshot
          guest={guest.name}
          snapshot={asked.snapshot.name}
          onClose={() => setAsked(null)}
          copied={(name) => navigate(`../${encodeURIComponent(name)}`, { relative: 'path' })}
        />
      )}
    </Headed>
  );
}

function NewSnapshot({ guest, onClose }: { guest: string; onClose: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [expires, setExpires] = useState('');
  const make = useMachineWrite(
    (api, body: object) => api.send('POST', `${guestPath(guest)}/snapshots`, body),
    onClose,
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    make.mutate({
      ...(name.trim() && { name: name.trim() }),
      ...(expires && { expires_at: new Date(expires).toISOString() }),
    });
  };
  return (
    <Modal heading={t('machine.snapshot.new')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Labelled label={t('machine.snapshot.name')}>
          {(id) => (
            <input
              id={id}
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoFocus
              autoComplete="off"
              spellCheck={false}
              className={field}
            />
          )}
        </Labelled>
        <Labelled label={t('machine.snapshot.expiresAt')}>
          {(id) => (
            <input
              id={id}
              type="datetime-local"
              value={expires}
              onChange={(event) => setExpires(event.target.value)}
              className={field}
            />
          )}
        </Labelled>
        <Failure error={make.error} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <button type="submit" className={primaryButton} disabled={make.isPending}>
            {t('machine.snapshot.make')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** `copied` hears the new guest's name, once the agent has made it. */
export function CopySnapshot({
  guest,
  snapshot,
  onClose,
  copied,
}: {
  guest: string;
  snapshot: string;
  onClose: () => void;
  copied: (name: string) => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const copy = useMachineWrite((api, given: string) =>
    api.send('POST', `${snapshotPath(guest, snapshot)}/copy`, { name: given }),
  );
  const valid = GUEST_NAME.test(name);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    copy.mutate(name, { onSuccess: () => copied(name) });
  };
  return (
    <Modal heading={t('machine.snapshot.copyHeading')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <p className="text-sm">{t('machine.snapshot.copyText').replace('{snapshot}', snapshot)}</p>
        <Labelled label={t('machine.guest.name')}>
          {(id) => (
            <input
              id={id}
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoFocus
              autoComplete="off"
              spellCheck={false}
              maxLength={63}
              aria-invalid={name !== '' && !GUEST_NAME.test(name)}
              className={field}
            />
          )}
        </Labelled>
        {name !== '' && !valid && (
          <p className="-mt-2 text-xs text-muted">{t('machine.guest.nameRule')}</p>
        )}
        {copy.isPending && (
          <p role="status" className="text-sm text-muted">
            {t('machine.snapshot.copying')}
          </p>
        )}
        <Failure error={copy.error} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <button type="submit" className={primaryButton} disabled={!valid || copy.isPending}>
            {t('machine.snapshot.copy')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
