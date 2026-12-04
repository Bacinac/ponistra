import { ArchiveRestore, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { ChoiceList, useChoice, type RowAction } from '../choice';
import { Cancel, Close, ConfirmDialog, Labelled, Modal } from '../dialogs';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { button, dangerButton, field, iconButton, primaryButton } from '../styles';
import {
  BACKUP_EVERY,
  copyPath,
  GUEST_NAME,
  guestPath,
  useBackup,
  useCopies,
  useMachineApi,
  useMachineWrite,
  type BackupRule,
  type BackupStatus,
  type Copy,
  type Coverage,
  type Guest,
  type Keep,
} from './api';
import { card, Fact, Facts, Failure, Loaded, Pill, table, useFormats } from './parts';
import { FileBrowser } from './SnapshotFiles';

/** Go's zero time, which the agent sends for a moment that has not come yet. */
const when = (iso: string | undefined) => (iso && !iso.startsWith('0001-') ? iso : undefined);

/** A policy as the agent keeps it, `hourly=24 daily=14`, in words: `24 hourly · 14 daily`. */
export function useKeeps() {
  const { t } = useI18n();
  const format = useFormats();
  return (value: string) =>
    value
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => {
        const [kind, count] = part.split('=');
        return (KEEPS as readonly string[]).includes(kind) && /^\d+$/.test(count ?? '')
          ? `${format.number(Number(count))} ${t(`machine.backup.keep.${kind as (typeof KEEPS)[number]}`)}`
          : part;
      })
      .join(' · ');
}

/** A guest's last copy in a word: failed, when, or why it waits; nothing while the machine has
 * no rule to copy by. */
export function LastCopy({ coverage, ruled }: { coverage: Coverage | undefined; ruled: boolean }) {
  const { t } = useI18n();
  const format = useFormats();
  if (!coverage || !ruled) return <>—</>;
  if (coverage.backup === 'never')
    return <span className="text-muted">{t('machine.backup.never')}</span>;
  const last = coverage.last;
  if (last?.error) {
    return (
      <span className="text-danger" title={last.error}>
        {t('machine.backup.failed')} {format.date(last.tried_at)}
      </span>
    );
  }
  if (when(last?.ok_at)) return <>{format.date(last!.ok_at)}</>;
  if (coverage.waiting) {
    return (
      <span className="text-muted" title={coverage.waiting}>
        {t('machine.backup.waiting')}
      </span>
    );
  }
  return <>—</>;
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
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [made, setMade] = useState('');
  const run = useMachineWrite((api) => api.send('POST', '/v1/backup/run'));
  const remove = useMachineWrite((api) => api.send('DELETE', '/v1/backup'));
  const { rule } = status;
  return (
    <div className="flex flex-col gap-6">
      <Headed
        heading={t('machine.backup')}
        action={
          <div className="flex flex-wrap gap-2">
            {rule && (
              <>
                <button
                  type="button"
                  className={button}
                  disabled={status.running || run.isPending}
                  onClick={() => run.mutate(undefined)}
                >
                  {t('machine.backup.run')}
                </button>
                <button
                  type="button"
                  className={dangerButton}
                  disabled={remove.isPending}
                  onClick={() => setRemoving(true)}
                >
                  {t('machine.backup.remove')}
                </button>
              </>
            )}
            <button type="button" className={primaryButton} onClick={() => setEditing(true)}>
              {t(rule ? 'machine.backup.edit' : 'machine.backup.set')}
            </button>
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
            {rule.datasets && rule.datasets.length > 0 && (
              <Fact label="machine.backup.datasets">
                {rule.datasets
                  .map((each) => [each.name, each.interval].filter(Boolean).join(' · '))
                  .join(', ')}
              </Fact>
            )}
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
                <Pill tone="quiet">{t('machine.backup.running')}</Pill>
              ) : status.run ? (
                <>
                  {format.date(status.run.finished_at ?? status.run.started_at)}
                  {status.run.error && (
                    <span className="block text-xs text-danger">{status.run.error}</span>
                  )}
                </>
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
              <span className="font-mono text-xs break-all select-all">
                {status.ssh_public_key}
              </span>
            </Fact>
          </Facts>
        )}
        {rule && local && <Password />}
      </Headed>
      {rule && <Coverages status={status} />}
      {rule && <CopyList />}
      {editing && (
        <RuleForm
          rule={rule}
          onClose={() => setEditing(false)}
          made={(password) => {
            setEditing(false);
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
          <button type="button" className={button} onClick={show}>
            {t('machine.backup.showPassword')}
          </button>
        </div>
      )}
      <Failure error={error} />
    </div>
  );
}

function Coverages({ status }: { status: BackupStatus }) {
  const { t } = useI18n();
  const format = useFormats();
  const guests = status.guests ?? [];
  const datasets = status.datasets ?? [];
  return (
    <Headed heading={t('machine.backup.coverage')}>
      {guests.length > 0 && (
        <div className="overflow-x-auto">
          <table className={table}>
            <thead>
              <tr>
                <th>{t('machine.guest')}</th>
                <th>{t('machine.backup.snapshots')}</th>
                <th>{t('machine.backup.every')}</th>
                <th>{t('machine.backup.last')}</th>
                <th>{t('machine.backup.next')}</th>
              </tr>
            </thead>
            <tbody>
              {guests.map((each) => (
                <tr key={each.guest}>
                  <td>
                    <Link
                      to={`../guests/${encodeURIComponent(each.guest)}`}
                      relative="path"
                      className="text-link hover:underline"
                    >
                      {each.guest}
                    </Link>
                  </td>
                  <td>
                    <Policy value={each.snapshots} exception={each.snapshots_exception} />
                  </td>
                  <td>
                    <Policy value={each.backup} exception={each.backup_exception} />
                  </td>
                  <td>
                    <LastCopy coverage={each} ruled />
                  </td>
                  <td>{format.date(when(each.next_at))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {datasets.length > 0 && (
        <div className="overflow-x-auto">
          <table className={table}>
            <thead>
              <tr>
                <th>{t('machine.backup.dataset')}</th>
                <th>{t('machine.backup.every')}</th>
                <th>{t('machine.backup.last')}</th>
                <th>{t('machine.backup.next')}</th>
              </tr>
            </thead>
            <tbody>
              {datasets.map((each) => (
                <tr key={each.name}>
                  <td className="font-mono text-xs">{each.name}</td>
                  <td>{each.interval || t('machine.backup.nightly')}</td>
                  <td>
                    {each.last?.error ? (
                      <span className="text-danger" title={each.last.error}>
                        {t('machine.backup.failed')} {format.date(each.last.tried_at)}
                      </span>
                    ) : (
                      format.date(when(each.last?.ok_at))
                    )}
                  </td>
                  <td>{format.date(when(each.next_at))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Headed>
  );
}

function Policy({ value, exception }: { value: string; exception: boolean }) {
  const { t } = useI18n();
  const keeps = useKeeps();
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span>{keeps(value) || '—'}</span>
      {exception && <Pill tone="quiet">{t('machine.backup.exception')}</Pill>}
    </span>
  );
}

/** A guest's coverage, its exception to its class, and its copies. */
export function GuestBackup({ guest }: { guest: Guest }) {
  const { t } = useI18n();
  const format = useFormats();
  const backup = useBackup();
  const [excepting, setExcepting] = useState(false);
  return (
    <Loaded query={backup}>
      {(status) => {
        const coverage = status.guests?.find((each) => each.guest === guest.name);
        return (
          <section className={card} aria-label={t('machine.backup')}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">{t('machine.backup')}</h2>
              {coverage && (
                <button type="button" className={button} onClick={() => setExcepting(true)}>
                  {t('machine.backup.exceptionEdit')}
                </button>
              )}
            </div>
            {!status.rule && <p className="text-sm text-muted">{t('machine.backup.none')}</p>}
            {coverage && (
              <Facts>
                <Fact label="machine.backup.snapshots">
                  <Policy value={coverage.snapshots} exception={coverage.snapshots_exception} />
                </Fact>
                <Fact label="machine.backup.every">
                  <Policy value={coverage.backup} exception={coverage.backup_exception} />
                </Fact>
                <Fact label="machine.backup.last">
                  <LastCopy coverage={coverage} ruled={!!status.rule} />
                  {coverage.last?.error && (
                    <span className="block text-xs text-danger">{coverage.last.error}</span>
                  )}
                </Fact>
                <Fact label="machine.backup.next">{format.date(when(coverage.next_at))}</Fact>
              </Facts>
            )}
            {status.rule && <CopyList guest={guest.name} />}
            {excepting && coverage && (
              <Exception
                guest={guest.name}
                coverage={coverage}
                onClose={() => setExcepting(false)}
              />
            )}
          </section>
        );
      }}
    </Loaded>
  );
}

function Exception({
  guest,
  coverage,
  onClose,
}: {
  guest: string;
  coverage: Coverage;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [snapshots, setSnapshots] = useState(
    coverage.snapshots_exception ? coverage.snapshots : '',
  );
  const [every, setEvery] = useState(coverage.backup_exception ? coverage.backup : '');
  const save = useMachineWrite(
    (api, body: object) => api.send('PUT', `${guestPath(guest)}/backup`, body),
    onClose,
  );
  const valid = every.trim() === '' || BACKUP_EVERY.test(every.trim());
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) save.mutate({ snapshots: snapshots.trim(), backup: every.trim() });
  };
  return (
    <Modal heading={`${t('machine.backup.exceptionEdit')} · ${guest}`} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Labelled label={t('machine.backup.snapshots')}>
          {(id) => (
            <input
              id={id}
              value={snapshots}
              placeholder={coverage.snapshots_exception ? '' : coverage.snapshots}
              onChange={(event) => setSnapshots(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              className={`${field} font-mono`}
            />
          )}
        </Labelled>
        <Labelled label={t('machine.backup.every')}>
          {(id) => (
            <input
              id={id}
              value={every}
              placeholder={coverage.backup_exception ? '' : coverage.backup}
              onChange={(event) => setEvery(event.target.value)}
              aria-invalid={!valid}
              autoComplete="off"
              spellCheck={false}
              className={`${field} font-mono`}
            />
          )}
        </Labelled>
        <Failure error={save.error} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <button type="submit" className={primaryButton} disabled={!valid || save.isPending}>
            {t('machine.backup.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** The copies in the repository, of one guest when named, newest first. */
function CopyList({ guest }: { guest?: string }) {
  const { t, formatNumber } = useI18n();
  const format = useFormats();
  const copies = useCopies(guest ? { guest } : {});
  const choice = useChoice((copies.data ?? []).map((copy) => copy.id));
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
            <div className="overflow-x-auto">
              <ChoiceList
                items={data}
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
                    <th>{t('machine.size')}</th>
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
                        <Link
                          {...opener}
                          to={`copies/${encodeURIComponent(copy.id)}`}
                          className="text-link hover:underline"
                        >
                          {format.date(copy.time)}
                        </Link>
                      )}
                      <span className="block font-mono text-xs text-muted">{copy.id}</span>
                    </td>
                    {!guest && (
                      <td>
                        {copy.guest ?? <span className="font-mono text-xs">{copy.dataset}</span>}
                      </td>
                    )}
                    <td>{copy.host}</td>
                    <td className="tabular-nums">{format.bytes(copy.bytes)}</td>
                    <td className="text-right whitespace-nowrap">
                      {!choosing && (
                        <>
                          <button
                            type="button"
                            className={iconButton}
                            onClick={() => setRestoring(copy)}
                          >
                            {t('machine.backup.restore')}
                          </button>
                          <button
                            type="button"
                            className={iconButton}
                            disabled={remove.isPending}
                            onClick={() => setDeleting([copy])}
                          >
                            {t('machine.backup.deleteCopy')}
                          </button>
                        </>
                      )}
                    </td>
                  </>
                )}
              </ChoiceList>
            </div>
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
            <input
              id={id}
              value={name}
              placeholder={copy.dataset}
              onChange={(event) => setName(event.target.value)}
              autoFocus
              autoComplete="off"
              spellCheck={false}
              aria-invalid={!valid}
              className={`${field} font-mono`}
            />
          )}
        </Labelled>
        <Failure error={restore.error} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <button type="submit" className={primaryButton} disabled={!valid || restore.isPending}>
            {t('machine.backup.restore')}
          </button>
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

const KEEPS = ['hourly', 'daily', 'weekly', 'monthly'] as const;

const DEFAULT_KEEP: Keep = { hourly: 24, daily: 7, weekly: 4, monthly: 12 };

const REDACTED = 'xxxxx';

type DatasetRow = { name: string; interval: string; exclude: string };

const INTERVAL = /^(?:(?:[1-9]|1\d|2[0-3])h|(?:[1-9]|[1-5]\d|60)d)$/;

/** The rule set whole: a `PUT` replaces it, so the backend's variables and a server's
 * certificate, which the machine never shows, are given again. */
function RuleForm({
  rule,
  onClose,
  made,
}: {
  rule: BackupRule | null;
  onClose: () => void;
  made: (password: string) => void;
}) {
  const { t } = useI18n();
  const redacted = !!rule?.repository.includes(REDACTED);
  const [repository, setRepository] = useState(redacted ? '' : (rule?.repository ?? ''));
  const [at, setAt] = useState(rule?.at ?? '01:30');
  const [keep, setKeep] = useState<Keep>(rule?.keep ?? DEFAULT_KEEP);
  const [env, setEnv] = useState((rule?.env ?? []).map((each) => `${each}=`).join('\n'));
  const [cacert, setCacert] = useState('');
  const [rclone, setRclone] = useState('');
  const [password, setPassword] = useState('');
  const [datasets, setDatasets] = useState<DatasetRow[]>(
    (rule?.datasets ?? []).map((each) => ({
      name: each.name,
      interval: each.interval ?? '',
      exclude: (each.exclude ?? []).join(', '),
    })),
  );
  const save = useMachineWrite(
    (api, body: object) => api.send<{ password?: string }>('PUT', '/v1/backup', body),
    (answer) => (answer.password ? made(answer.password) : onClose()),
  );
  const lines = env
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const pairs = lines.map((line) => {
    const at = line.indexOf('=');
    return at > 0 ? [line.slice(0, at).trim(), line.slice(at + 1).trim()] : [line, ''];
  });
  const valid =
    repository.trim() !== '' &&
    !repository.includes(REDACTED) &&
    /^\d{2}:\d{2}$/.test(at) &&
    KEEPS.every((each) => Number.isInteger(keep[each]) && keep[each] >= 0) &&
    pairs.every(([name, value]) => /^[A-Z][A-Z0-9_]*$/.test(name) && value !== '') &&
    (!rule?.cacert_sha256 || cacert.trim() !== '') &&
    datasets.every(
      (each) => each.name.trim() !== '' && (each.interval === '' || INTERVAL.test(each.interval)),
    );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    save.mutate({
      repository: repository.trim(),
      at,
      keep,
      ...(pairs.length > 0 && { env: Object.fromEntries(pairs) }),
      ...(cacert.trim() && { cacert: cacert.trim() }),
      ...(rclone.trim() && { rclone_config: rclone.trim() }),
      ...(password && { password }),
      datasets: datasets.map((each) => ({
        name: each.name.trim(),
        ...(each.interval && { interval: each.interval }),
        ...(each.exclude.trim() && {
          exclude: each.exclude
            .split(',')
            .map((part) => part.trim())
            .filter(Boolean),
        }),
      })),
    });
  };

  const area = (label: string, value: string, set: (value: string) => void, placeholder = '') => (
    <Labelled label={label}>
      {(id) => (
        <textarea
          id={id}
          value={value}
          placeholder={placeholder}
          onChange={(event) => set(event.target.value)}
          rows={3}
          spellCheck={false}
          className={`${field} font-mono text-xs`}
        />
      )}
    </Labelled>
  );
  const setRow = (index: number, change: Partial<DatasetRow>) =>
    setDatasets((rows) => rows.map((row, at) => (at === index ? { ...row, ...change } : row)));

  return (
    <Modal wide heading={t(rule ? 'machine.backup.edit' : 'machine.backup.set')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Labelled label={t('machine.backup.repository')}>
          {(id) => (
            <input
              id={id}
              value={repository}
              placeholder={redacted ? rule!.repository : 'sftp:backup@nas:/srv/restic'}
              onChange={(event) => setRepository(event.target.value)}
              autoFocus
              autoComplete="off"
              spellCheck={false}
              className={`${field} font-mono`}
            />
          )}
        </Labelled>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Labelled label={t('machine.backup.at')}>
            {(id) => (
              <input
                id={id}
                type="time"
                value={at}
                onChange={(event) => setAt(event.target.value)}
                className={field}
              />
            )}
          </Labelled>
          {KEEPS.map((each) => (
            <Labelled
              key={each}
              label={`${t('machine.backup.keep')} · ${t(`machine.backup.keep.${each}`)}`}
            >
              {(id) => (
                <input
                  id={id}
                  type="number"
                  min={0}
                  value={keep[each]}
                  onChange={(event) =>
                    setKeep((old) => ({ ...old, [each]: Number(event.target.value) }))
                  }
                  className={field}
                />
              )}
            </Labelled>
          ))}
        </div>
        {area(t('machine.backup.env'), env, setEnv, 'AWS_ACCESS_KEY_ID=…')}
        {area(
          t('machine.backup.cacert'),
          cacert,
          setCacert,
          rule?.cacert_sha256 ? `SHA-256 ${rule.cacert_sha256}` : '-----BEGIN CERTIFICATE-----',
        )}
        {area(
          t('machine.backup.rclone'),
          rclone,
          setRclone,
          rule?.rclone_remotes?.length
            ? rule.rclone_remotes.map((each) => `[${each}]`).join(' ')
            : '[onedrive]',
        )}
        <div className="flex flex-col gap-2 text-sm">
          <span className="text-muted">{t('machine.backup.datasets')}</span>
          {datasets.map((row, index) => (
            <div key={index} className="grid grid-cols-[2fr_1fr_2fr_auto] items-center gap-2">
              <input
                aria-label={t('machine.backup.dataset')}
                value={row.name}
                placeholder="tank/photos"
                onChange={(event) => setRow(index, { name: event.target.value })}
                spellCheck={false}
                className={`${field} font-mono`}
              />
              <input
                aria-label={t('machine.backup.every')}
                value={row.interval}
                placeholder={t('machine.backup.nightly')}
                onChange={(event) => setRow(index, { interval: event.target.value })}
                aria-invalid={row.interval !== '' && !INTERVAL.test(row.interval)}
                spellCheck={false}
                className={`${field} font-mono`}
              />
              <input
                aria-label={t('machine.backup.exclude')}
                value={row.exclude}
                placeholder={t('machine.backup.exclude')}
                onChange={(event) => setRow(index, { exclude: event.target.value })}
                spellCheck={false}
                className={`${field} font-mono`}
              />
              <button
                type="button"
                className={iconButton}
                aria-label={t('machine.backup.datasetRemove')}
                onClick={() => setDatasets((rows) => rows.filter((_, at) => at !== index))}
              >
                ×
              </button>
            </div>
          ))}
          <div>
            <button
              type="button"
              className={button}
              onClick={() =>
                setDatasets((rows) => [...rows, { name: '', interval: '', exclude: '' }])
              }
            >
              {t('machine.backup.datasetAdd')}
            </button>
          </div>
        </div>
        <Labelled label={t('machine.backup.repositoryPassword')}>
          {(id) => (
            <input
              id={id}
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="off"
              className={field}
            />
          )}
        </Labelled>
        <Failure error={save.error} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <button type="submit" className={primaryButton} disabled={!valid || save.isPending}>
            {t('machine.backup.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
