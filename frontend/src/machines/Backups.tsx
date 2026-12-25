import { ArchiveRestore, Pencil, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { ActionButtons, ChoiceList, useChoice, type RowAction } from '../choice';
import { Cancel, Close, ConfirmDialog, Labelled, Modal } from '../dialogs';
import { Headed } from '../headed';
import { ActionsMenu, MenuItem } from '../menu';
import { useI18n } from '../i18n';
import {
  copyPath,
  GUEST_NAME,
  KEEPS,
  olderKeep,
  useBackup,
  useBackupDisks,
  useCopies,
  useGuests,
  useMachine,
  useMachineApi,
  useMachineWrite,
} from './api';
import type { BackupStatus, Copy, Coverage, Guest, Keep } from './contract';
import { RuleForm, useTestEvery } from './BackupRule';
import { CoveredList, DatasetName, Exception } from './Covered';
import { shown } from './names';
import { amount, Fact, Facts, Failure, Loaded, table, useFormats } from './parts';
import { FileBrowser } from './SnapshotFiles';
import { PublicKey } from '../vault/parts';
import { Button, IconButton, Input, Status, TextLink, Tip, Wide } from '../controls';

/** Go's zero time, which the agent sends for a moment that has not come yet. */
export const when = (iso: string | undefined) =>
  iso && !iso.startsWith('0001-') ? iso : undefined;

/** A snapshot policy in words, `24 hourly · 14 daily`, one that takes none `never`, and none in
 * force empty; an agent before retention.Keep gives it as `hourly=24 daily=14`. */
export function useKeeps() {
  const { t } = useI18n();
  const format = useFormats();
  const words = (kind: (typeof KEEPS)[number], count: number) =>
    `${format.number(count)} ${t(`machine.backup.keep.${kind}`)}`;
  return (keep: Keep | string | null): string => {
    if (keep === null) return '';
    if (olderKeep(keep))
      return keep
        .split(/\s+/)
        .filter(Boolean)
        .map((part) => {
          const [kind, count] = part.split('=');
          return (KEEPS as readonly string[]).includes(kind) && /^\d+$/.test(count ?? '')
            ? words(kind as (typeof KEEPS)[number], Number(count))
            : part;
        })
        .join(' · ');
    const taken = KEEPS.filter((each) => keep[each] > 0);
    return taken.length > 0
      ? taken.map((each) => words(each, keep[each])).join(' · ')
      : t('machine.backup.never');
  };
}

/** What a guest goes by, from its own name: the name people gave it where this machine has the
 * guest, else its own with a capital. */
export function useGuestShown() {
  const guests = useGuests().data;
  return (name: string) => shown(guests?.find((each) => each.name === name) ?? { name });
}

const EVERY = /^(\d+)([hd])$/;

/** How often a guest or a dataset is copied, as its machine writes it: `never`, hours as `6h`,
 * days as `3d`, and empty or `1d` for the rule's nightly copy. */
export function useEvery() {
  const { t, tCount, formatNumber } = useI18n();
  return (value: string) => {
    if (value === 'never') return t('machine.backup.never');
    if (value === '' || value === '1d') return t('machine.backup.nightly');
    const [, count, unit] = EVERY.exec(value) ?? [];
    if (!count) return value;
    return unit === 'h'
      ? t('machine.backup.hours').replace('{n}', formatNumber(Number(count)))
      : tCount('machine.backup.days', Number(count));
  };
}

/** A guest's last copy in a word: failed, when, or why it waits; nothing while the machine has
 * no rule to copy by. */
export function LastCopy({
  coverage,
  ruled,
  tested = true,
}: {
  coverage: Coverage | undefined;
  ruled: boolean;
  /** Says a failed restore test of the copy too, where no fact of its own stands beside. */
  tested?: boolean;
}) {
  const { t } = useI18n();
  const format = useFormats();
  if (!coverage || !ruled) return <>—</>;
  if (coverage.backup === 'never')
    return <span className="text-muted">{t('machine.backup.never')}</span>;
  const last = coverage.last;
  if (last?.error) {
    return (
      <span className="inline-flex items-center gap-1">
        <Status state="critical" size={14} label={`${t('machine.backup.failed')}: ${last.error}`} />
        {format.date(last.tried_at)}
      </span>
    );
  }
  if (when(last?.ok_at)) {
    return (
      <span className="inline-flex items-center gap-1">
        {format.date(last!.ok_at)}
        {tested && coverage.test && !coverage.test.ok && (
          <Status
            state="critical"
            size={14}
            label={[t('machine.backup.test.failed'), coverage.test.error]
              .filter(Boolean)
              .join(': ')}
          />
        )}
      </span>
    );
  }
  if (coverage.waiting) {
    return (
      <Status
        state="busy"
        size={14}
        label={`${t('machine.backup.waiting')}: ${coverage.waiting}`}
      />
    );
  }
  return <>—</>;
}

/** A guest's last restore test: when, whether it passed and how far it came. */
function TestOutcome({ coverage }: { coverage: Coverage }) {
  const { t } = useI18n();
  const format = useFormats();
  const test = coverage.test;
  if (!test) return <span className="text-muted">{t('machine.backup.test.none')}</span>;
  if (!test.ok) {
    return (
      <span className="inline-flex items-center gap-1">
        <Status
          state="critical"
          size={14}
          label={[t('machine.backup.test.failed'), test.error].filter(Boolean).join(': ')}
        />
        {format.date(test.at)}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <Status
        state="ok"
        size={14}
        label={[
          t('machine.backup.test.ok'),
          test.confirmed_by && t(`machine.backup.test.${test.confirmed_by}`),
        ]
          .filter(Boolean)
          .join(' · ')}
      />
      {format.date(test.at)}
    </span>
  );
}

/** The machine's one backup rule, what it covers and the copies in its repository. */
export function Backups() {
  const backup = useBackup();
  return <Loaded query={backup}>{(data) => <BackupParts status={data} />}</Loaded>;
}

function BackupParts({ status }: { status: BackupStatus }) {
  const { t } = useI18n();
  const format = useFormats();
  const local = !useMachineApi().throughPonistra;
  const [search, setSearch] = useSearchParams();
  const returned = search.get('backup');
  const [opened, setEditing] = useState(false);
  const editing = opened || returned !== null;
  const close = () => {
    setEditing(false);
    if (returned !== null) setSearch({}, { replace: true });
  };
  const [removing, setRemoving] = useState(false);
  const [made, setMade] = useState('');
  const run = useMachineWrite((api) => api.send('POST', '/v1/backup/run'));
  const remove = useMachineWrite((api) => api.send('DELETE', '/v1/backup'));
  const { rule } = status;
  // An agent that lists no disks is also one that drops the keys a changed rule leaves out.
  const disks = useBackupDisks();
  const keyed =
    rule && (rule.env?.length || rule.cacert_sha256 || rule.repository.includes(':xxxxx@'));
  const locked = !!keyed && !disks.data;
  const hostname = useMachine().data?.hostname;
  const testEvery = useTestEvery();
  return (
    <div className="flex flex-col gap-6">
      <Headed
        heading={t('machine.backup')}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {rule && (
              <>
                <ActionsMenu>
                  <MenuItem
                    icon={Trash2}
                    label={t('machine.backup.remove')}
                    disabled={remove.isPending}
                    onSelect={() => setRemoving(true)}
                  />
                </ActionsMenu>
                <Button
                  disabled={status.running || run.isPending}
                  onClick={() => run.mutate(undefined)}
                >
                  {t('machine.backup.run')}
                </Button>
              </>
            )}
            <Button
              tone="primary"
              disabled={locked}
              title={locked && disks.error ? t('machine.backup.older') : undefined}
              onClick={() => setEditing(true)}
            >
              {t(rule ? 'machine.backup.edit' : 'machine.backup.set')}
            </Button>
          </div>
        }
      >
        <Failure error={run.error} />
        <Failure error={remove.error} />
        {rule ? (
          <Facts>
            <Fact label="machine.backup.repository">
              <span className="font-mono text-xs break-all">{rule.repository}</span>
            </Fact>
            <Fact label="machine.backup.at">{rule.at}</Fact>
            <Fact label="machine.backup.keep">
              <KeepText keep={rule.keep} />
            </Fact>
            <Fact label="machine.backup.test">
              {rule.test === undefined ? (
                <span role="alert" className="text-danger">
                  {t('machine.backup.test.outdated')}
                </span>
              ) : (
                testEvery(rule.test)
              )}
            </Fact>
            {rule.env && rule.env.length > 0 && (
              <Fact label="machine.backup.env">
                <span className="font-mono text-xs">{rule.env.join(', ')}</span>
              </Fact>
            )}
            {rule.rclone_remotes && rule.rclone_remotes.length > 0 && (
              <Fact label="machine.backup.rclone">{rule.rclone_remotes.join(', ')}</Fact>
            )}
            {rule.cacert_sha256 && (
              <Fact label="machine.backup.cacert">
                <span className="font-mono text-xs break-all">{rule.cacert_sha256}</span>
              </Fact>
            )}
            <Fact label="machine.backup.lastRun">
              {status.running ? (
                <Status state="busy" label={t('machine.backup.running')} />
              ) : status.run ? (
                <span className="inline-flex items-center gap-1">
                  {format.date(status.run.finished_at ?? status.run.started_at)}
                  {status.run.error && (
                    <Status state="critical" size={14} label={status.run.error} />
                  )}
                </span>
              ) : (
                '—'
              )}
            </Fact>
          </Facts>
        ) : (
          <p className="text-sm text-muted">{t('machine.backup.none')}</p>
        )}
        {status.ssh_public_key && (
          <Facts>
            <Fact label="machine.backup.sshKey">
              <PublicKey value={status.ssh_public_key} />
            </Fact>
          </Facts>
        )}
        {rule && local && <Password />}
      </Headed>
      {rule && <CoveredList status={status} rule={rule} locked={locked} />}
      {rule && <CopyList />}
      {editing && !locked && hostname !== undefined && (
        <RuleForm
          status={status}
          hostname={hostname}
          returned={returned}
          onClose={close}
          made={(password) => {
            close();
            setMade(password);
          }}
        />
      )}
      {made && (
        <Modal heading={t('machine.backup.password')} onClose={() => setMade('')}>
          <p className="text-sm">{t('machine.backup.passwordMade')}</p>
          <p className="font-mono text-sm break-all select-all">{made}</p>
          <div className="flex justify-end">
            <Close />
          </div>
        </Modal>
      )}
      {removing && (
        <ConfirmDialog
          heading={t('machine.backup.remove')}
          confirmLabel={t('machine.backup.remove')}
          onConfirm={() => remove.mutate(undefined)}
          onClose={() => setRemoving(false)}
        >
          {t('machine.backup.removeText')}
        </ConfirmDialog>
      )}
    </div>
  );
}

function KeepText({ keep }: { keep: Keep }) {
  const { t } = useI18n();
  const format = useFormats();
  return (
    <>
      {KEEPS.map((each) => `${format.number(keep[each])} ${t(`machine.backup.keep.${each}`)}`).join(
        ' · ',
      )}
    </>
  );
}

/** The machine's repository password, read only on its own page: Ponistra holds its own. */
function Password() {
  const { t } = useI18n();
  const api = useMachineApi();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<Error | null>(null);
  const show = () =>
    api
      .get<{ password: string }>('/v1/backup/password')
      .then((answer) => setPassword(answer.password))
      .catch(setError);
  return (
    <div className="flex flex-col gap-1 text-sm">
      {password ? (
        <p className="font-mono break-all select-all">{password}</p>
      ) : (
        <div>
          <Button onClick={show}>{t('machine.backup.showPassword')}</Button>
        </div>
      )}
      <Failure error={error} />
    </div>
  );
}

export function Policy({
  said,
  exception,
  error,
}: {
  said: string;
  exception: boolean;
  /** Why the policy the machine keeps cannot be read, in place of it. */
  error?: string;
}) {
  const { t } = useI18n();
  return (
    <span className="flex flex-wrap items-center gap-2">
      {error ? <Status state="critical" label={error} /> : <span>{said || '—'}</span>}
      {exception && (
        <Tip text={t('machine.backup.exception')}>
          <Pencil aria-hidden size={14} className="text-muted" />
        </Tip>
      )}
    </span>
  );
}

/** A guest's coverage, its exception to its class, and its copies. */
export function GuestBackup({ guest }: { guest: Guest }) {
  const { t } = useI18n();
  const format = useFormats();
  const keeps = useKeeps();
  const every = useEvery();
  const backup = useBackup();
  const [excepting, setExcepting] = useState(false);
  const test = useMachineWrite((api) => api.send('POST', '/v1/backup/test', { guest: guest.name }));
  return (
    <Loaded query={backup}>
      {(status) => {
        const coverage = status.guests?.find((each) => each.guest === guest.name);
        const testing = !!coverage && status.rule?.test !== undefined;
        return (
          <Headed
            heading={t('machine.backup')}
            action={
              coverage && (
                <div className="flex flex-wrap gap-2">
                  {testing && (
                    <Button
                      disabled={!when(coverage.last?.ok_at) || status.running || test.isPending}
                      onClick={() => test.mutate(undefined)}
                    >
                      {t('machine.backup.test.run')}
                    </Button>
                  )}
                  <IconButton
                    disabled={olderKeep(coverage.snapshots)}
                    onClick={() => setExcepting(true)}
                    label={t('machine.backup.exceptionEdit')}
                  >
                    <Pencil size={16} aria-hidden />
                  </IconButton>
                </div>
              )
            }
          >
            <Failure error={test.error} />
            {!status.rule && <p className="text-sm text-muted">{t('machine.backup.none')}</p>}
            {coverage && (
              <Facts>
                <Fact label="machine.backup.snapshots">
                  <Policy
                    said={keeps(coverage.snapshots)}
                    exception={coverage.snapshots_exception}
                    error={coverage.snapshots_error}
                  />
                </Fact>
                <Fact label="machine.backup.every">
                  <Policy said={every(coverage.backup)} exception={coverage.backup_exception} />
                </Fact>
                <Fact label="machine.backup.last">
                  <LastCopy coverage={coverage} ruled={!!status.rule} tested={false} />
                  {coverage.last?.error && (
                    <span className="block text-xs text-danger">{coverage.last.error}</span>
                  )}
                </Fact>
                <Fact label="machine.backup.next">{format.date(when(coverage.next_at))}</Fact>
                {status.rule && (
                  <Fact label="machine.backup.test">
                    {testing ? (
                      <TestOutcome coverage={coverage} />
                    ) : (
                      <span role="alert" className="text-danger">
                        {t('machine.backup.test.outdated')}
                      </span>
                    )}
                  </Fact>
                )}
                {testing && (
                  <Fact label="machine.backup.test.next">
                    {format.date(when(coverage.test_next_at))}
                  </Fact>
                )}
              </Facts>
            )}
            {status.rule && <CopyList guest={guest.name} />}
            {excepting && coverage && (
              <Exception guests={[coverage]} onClose={() => setExcepting(false)} />
            )}
          </Headed>
        );
      }}
    </Loaded>
  );
}

/** How many copies stand on the page until older ones are asked for. */
const COPIES_PAGE = 20;

/** The copies in the repository, of one guest when named, newest first, a page at a time. */
function CopyList({ guest }: { guest?: string }) {
  const { t, formatNumber } = useI18n();
  const format = useFormats();
  const guestShown = useGuestShown();
  const copies = useCopies(guest ? { guest } : {});
  const [shown, setShown] = useState(COPIES_PAGE);
  const choice = useChoice((copies.data ?? []).slice(0, shown).map((copy) => copy.id));
  const [restoring, setRestoring] = useState<Copy | null>(null);
  const [deleting, setDeleting] = useState<Copy[] | null>(null);
  const [restored, setRestored] = useState('');
  const remove = useMachineWrite(
    (api, gone: Copy[]) => Promise.all(gone.map((copy) => api.send('DELETE', copyPath(copy.id)))),
    () => choice.choose([]),
  );
  const actionsOf = (on: Copy[]): RowAction[] => [
    {
      icon: ArchiveRestore,
      label: t('machine.backup.restore'),
      disabled: on.length !== 1,
      onSelect: () => setRestoring(on[0]),
    },
    {
      icon: Trash2,
      label: t('machine.backup.deleteCopy'),
      disabled: remove.isPending,
      onSelect: () => setDeleting(on),
    },
  ];
  return (
    <Headed heading={t('machine.backup.copies')}>
      {restored && (
        <p role="status" className="text-sm">
          {t('machine.backup.restoring').replace('{name}', restored)}
        </p>
      )}
      <Failure error={remove.error} />
      <Loaded query={copies}>
        {(data) =>
          data.length === 0 ? (
            <p className="text-sm text-muted">{t('machine.backup.noCopies')}</p>
          ) : (
            <>
              <Wide>
                <ChoiceList
                  items={data.slice(0, shown)}
                  idOf={(copy) => copy.id}
                  choice={choice}
                  label={t('machine.backup.copies')}
                  shape="table"
                  className={table}
                  head={
                    <>
                      <th>{t('machine.backup.copy')}</th>
                      {!guest && <th>{t('machine.backup.of')}</th>}
                      <th>{t('machine.backup.host')}</th>
                      <th className="text-right!">{t('machine.size')} GB</th>
                      <th>
                        <span className="sr-only">{t('machine.actions')}</span>
                      </th>
                    </>
                  }
                  actions={actionsOf}
                  onRemove={setDeleting}
                >
                  {(copy, { opener, choosing }) => (
                    <>
                      <td>
                        {copy.kind === 'vm' ? (
                          <span {...opener} tabIndex={0}>
                            {format.date(copy.time)}
                          </span>
                        ) : (
                          <TextLink {...opener} to={`copies/${encodeURIComponent(copy.id)}`}>
                            {format.date(copy.time)}
                          </TextLink>
                        )}
                        <span className="block font-mono text-xs text-muted">{copy.id}</span>
                      </td>
                      {!guest && (
                        <td>
                          {copy.guest ? (
                            guestShown(copy.guest)
                          ) : (
                            <DatasetName name={copy.dataset ?? ''} />
                          )}
                        </td>
                      )}
                      <td>{copy.host}</td>
                      <td className={amount}>{format.gb(copy.bytes)}</td>
                      <td className="pr-0! text-right whitespace-nowrap">
                        {!choosing && <ActionButtons actions={actionsOf([copy])} />}
                      </td>
                    </>
                  )}
                </ChoiceList>
              </Wide>
              {data.length > shown && (
                <div>
                  <Button onClick={() => setShown(shown + COPIES_PAGE)}>
                    {t('machine.backup.olderCopies')}
                  </Button>
                </div>
              )}
            </>
          )
        }
      </Loaded>
      {restoring && (
        <RestoreCopy
          copy={restoring}
          onClose={() => setRestoring(null)}
          restored={(name) => {
            setRestoring(null);
            setRestored(name);
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          heading={t('machine.backup.deleteCopy')}
          confirmLabel={t('machine.backup.deleteCopy')}
          onConfirm={() => remove.mutate(deleting)}
          onClose={() => setDeleting(null)}
        >
          {deleting.length === 1
            ? t('machine.backup.deleteCopyText').replace('{copy}', deleting[0].id)
            : `${t('explorer.selected')}: ${formatNumber(deleting.length)}. ${t('machine.backup.deleteCopiesText')}`}
        </ConfirmDialog>
      )}
    </Headed>
  );
}

const day = (iso: string) => iso.slice(0, 10).replaceAll('-', '');

/** A copy back beside what is there: a guest under a free name, a dataset under a free name
 * whose parent exists, the copied dataset's own when left empty. */
function RestoreCopy({
  copy,
  onClose,
  restored,
}: {
  copy: Copy;
  onClose: () => void;
  restored: (name: string) => void;
}) {
  const { t } = useI18n();
  const dataset = !copy.guest;
  const [name, setName] = useState(dataset ? '' : `${copy.guest}-${day(copy.time)}`.slice(0, 63));
  const restore = useMachineWrite(
    (api, given: string) =>
      api.send<{ guest?: string; dataset?: string }>('POST', `${copyPath(copy.id)}/restore`, {
        name: given,
      }),
    (answer) => restored(answer.guest ?? answer.dataset ?? name),
  );
  const valid = dataset ? !/\s/.test(name) : GUEST_NAME.test(name);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) restore.mutate(name.trim());
  };
  return (
    <Modal heading={t('machine.backup.restore')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <p className="text-sm">
          {t(dataset ? 'machine.backup.restoreDataset' : 'machine.backup.restoreGuest')}
        </p>
        <Labelled label={t(dataset ? 'machine.backup.dataset' : 'machine.guest.name')}>
          {(id) => (
            <Input
              id={id}
              value={name}
              placeholder={copy.dataset}
              onChange={(event) => setName(event.target.value)}
              autoFocus
              autoComplete="off"
              spellCheck={false}
              aria-invalid={!valid}
              className="font-mono"
            />
          )}
        </Labelled>
        <Failure error={restore.error} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <Button tone="primary" type="submit" disabled={!valid || restore.isPending}>
            {t('machine.backup.restore')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** The files of a container's or a dataset's copy, coming back into the guest or dataset. */
export function CopyFiles() {
  const { t } = useI18n();
  const format = useFormats();
  const { name, copy = '' } = useParams();
  const copies = useCopies(name ? { guest: name } : {});
  const found = copies.data?.find((each) => each.id === copy);
  return (
    <FileBrowser
      back={name ?? t('machine.backup')}
      heading={`${t('machine.files')} · ${found ? format.date(found.time) : copy}`}
      into={found?.guest ?? found?.dataset ?? name ?? ''}
      files={(path) => `${copyPath(copy)}/files?${new URLSearchParams({ path })}`}
      restore={`${copyPath(copy)}/files/restore`}
    />
  );
}
