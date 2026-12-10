import { Pencil, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ChoiceList, useChoice, type RowAction } from '../choice';
import { Cancel, ConfirmDialog, Labelled, Modal, Picker } from '../dialogs';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { button, field, primaryButton } from '../styles';
import {
  BACKUP_EVERY,
  guestPath,
  useDatasets,
  useMachineWrite,
  type BackupDataset,
  type BackupRule,
  type BackupStatus,
  type Coverage,
  type DatasetCoverage,
} from './api';
import { LastCopy, Policy, when } from './Backups';
import { titleOf } from './names';
import { Failure, table, useFormats } from './parts';
import { same } from '../same';

const INTERVALS = ['1h', '3h', '6h', '12h', '2d', '7d', '30d'];

type Covered =
  | { id: string; guest: Coverage; dataset?: never }
  | { id: string; guest?: never; dataset: DatasetCoverage };

const guestsOf = (some: Covered[]) => some.flatMap((each) => each.guest ?? []);
const datasetsOf = (some: Covered[]) => some.flatMap((each) => each.dataset ?? []);

const within = (name: string, root: string) => name === root || name.startsWith(`${root}/`);

/** A dataset by its standard name where it carries one, its own name below. */
export function DatasetName({ name }: { name: string }) {
  const dataset = useDatasets().data?.find((each) => each.name === name);
  const title = dataset && titleOf(dataset);
  return (
    <>
      {title}
      <span className={`font-mono text-xs ${title ? 'block text-muted' : ''}`}>{name}</span>
    </>
  );
}

/** The rule with other datasets: the machine keeps its keys while the repository stays. */
const useDatasetWrite = (rule: BackupRule, onDone: () => void) =>
  useMachineWrite(
    (api, datasets: BackupDataset[]) =>
      api.send('PUT', '/v1/backup', {
        repository: rule.repository,
        at: rule.at,
        keep: rule.keep,
        datasets,
      }),
    onDone,
  );

/** What the rule copies, every guest and the datasets given to it, each edited from its menu or
 * several at once. A locked rule's datasets stay as they are. */
export function CoveredList({
  status,
  rule,
  locked,
}: {
  status: BackupStatus;
  rule: BackupRule;
  locked: boolean;
}) {
  const { t } = useI18n();
  const format = useFormats();
  const items: Covered[] = [
    ...(status.guests ?? []).map((guest) => ({ id: `guest:${guest.guest}`, guest })),
    ...(status.datasets ?? []).map((dataset) => ({ id: `dataset:${dataset.name}`, dataset })),
  ];
  const choice = useChoice(items.map((each) => each.id));
  const [editing, setEditing] = useState<Covered[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<DatasetCoverage[] | null>(null);
  const given = rule.datasets ?? [];
  const remove = useDatasetWrite(rule, () => choice.choose([]));
  const done = () => {
    setEditing(null);
    choice.choose([]);
  };
  const removable = (on: Covered[]) =>
    !locked && !remove.isPending && on.length > 0 && guestsOf(on).length === 0;
  const actionsOf = (on: Covered[]): RowAction[] => [
    {
      icon: Pencil,
      label: t('machine.backup.coveredEdit'),
      disabled: guestsOf(on).length > 0 ? datasetsOf(on).length > 0 : locked,
      onSelect: () => setEditing(on),
    },
    ...(datasetsOf(on).length > 0
      ? [
          {
            icon: Trash2,
            label: t('machine.backup.datasetRemove'),
            disabled: !removable(on),
            onSelect: () => setRemoving(datasetsOf(on)),
          },
        ]
      : []),
  ];
  return (
    <Headed
      heading={t('machine.backup.coverage')}
      action={
        <button type="button" className={button} disabled={locked} onClick={() => setAdding(true)}>
          {t('machine.backup.datasetAdd')}
        </button>
      }
    >
      <Failure error={remove.error} />
      {items.length > 0 && (
        <div className="overflow-x-auto">
          <ChoiceList
            items={items}
            idOf={(each) => each.id}
            choice={choice}
            label={t('machine.backup.coverage')}
            shape="table"
            className={table}
            head={
              <>
                <th>{t('machine.data.name')}</th>
                <th>{t('machine.backup.snapshots')}</th>
                <th>{t('machine.backup.every')}</th>
                <th>{t('machine.backup.last')}</th>
                <th>{t('machine.backup.next')}</th>
              </>
            }
            actions={actionsOf}
            onRemove={(on) => removable(on) && setRemoving(datasetsOf(on))}
          >
            {(each, { opener }) =>
              each.guest ? (
                <>
                  <td>
                    <Link
                      {...opener}
                      to={`../guests/${encodeURIComponent(each.guest.guest)}`}
                      relative="path"
                      className="text-link hover:underline"
                    >
                      {each.guest.guest}
                    </Link>
                  </td>
                  <td>
                    <Policy
                      value={each.guest.snapshots}
                      exception={each.guest.snapshots_exception}
                    />
                  </td>
                  <td>
                    <Policy value={each.guest.backup} exception={each.guest.backup_exception} />
                  </td>
                  <td>
                    <LastCopy coverage={each.guest} ruled />
                  </td>
                  <td>{format.date(when(each.guest.next_at))}</td>
                </>
              ) : (
                <>
                  <td>
                    <button
                      type="button"
                      {...opener}
                      onClick={(event) => {
                        opener.onClick(event);
                        if (!event.defaultPrevented && !locked) setEditing([each]);
                      }}
                      className="text-left hover:underline"
                    >
                      <DatasetName name={each.dataset.name} />
                    </button>
                  </td>
                  <td>—</td>
                  <td>{each.dataset.interval || t('machine.backup.nightly')}</td>
                  <td>
                    {each.dataset.last?.error ? (
                      <span className="text-danger" title={each.dataset.last.error}>
                        {t('machine.backup.failed')} {format.date(each.dataset.last.tried_at)}
                      </span>
                    ) : (
                      format.date(when(each.dataset.last?.ok_at))
                    )}
                  </td>
                  <td>{format.date(when(each.dataset.next_at))}</td>
                </>
              )
            }
          </ChoiceList>
        </div>
      )}
      {editing &&
        (guestsOf(editing).length > 0 ? (
          <Exception guests={guestsOf(editing)} onClose={() => setEditing(null)} done={done} />
        ) : (
          <DatasetForm
            rule={rule}
            edited={given.filter((one) =>
              datasetsOf(editing).some((each) => each.name === one.name),
            )}
            onClose={() => setEditing(null)}
            done={done}
          />
        ))}
      {adding && (
        <DatasetForm
          rule={rule}
          edited={[]}
          onClose={() => setAdding(false)}
          done={() => setAdding(false)}
        />
      )}
      {removing && (
        <ConfirmDialog
          heading={t('machine.backup.datasetRemove')}
          confirmLabel={t('machine.backup.datasetRemove')}
          onConfirm={() =>
            remove.mutate(given.filter((one) => !removing.some((each) => each.name === one.name)))
          }
          onClose={() => setRemoving(null)}
        >
          {removing.map((each) => each.name).join(', ')}
        </ConfirmDialog>
      )}
    </Headed>
  );
}

/** What all of them have, empty where they differ. */
const shared = (values: string[]) => (new Set(values).size === 1 ? values[0] : '');

/** The exception of guests to their classes, the same for all of them. */
export function Exception({
  guests,
  onClose,
  done = onClose,
}: {
  guests: Coverage[];
  onClose: () => void;
  done?: () => void;
}) {
  const { t, formatNumber } = useI18n();
  const [snapshots, setSnapshots] = useState(
    shared(guests.map((each) => (each.snapshots_exception ? each.snapshots : ''))),
  );
  const [every, setEvery] = useState(
    shared(guests.map((each) => (each.backup_exception ? each.backup : ''))),
  );
  const save = useMachineWrite(
    (api, body: object) =>
      Promise.all(guests.map((each) => api.send('PUT', `${guestPath(each.guest)}/backup`, body))),
    done,
  );
  const valid = every.trim() === '' || BACKUP_EVERY.test(every.trim());
  const unchanged = guests.every(
    (each) =>
      (each.snapshots_exception ? each.snapshots : '') === snapshots.trim() &&
      (each.backup_exception ? each.backup : '') === every.trim(),
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) save.mutate({ snapshots: snapshots.trim(), backup: every.trim() });
  };
  const own = (is: boolean, value: string) => (is ? '' : value);
  const about =
    guests.length === 1
      ? guests[0].guest
      : `${t('machine.page.guests')}: ${formatNumber(guests.length)}`;
  return (
    <Modal heading={`${t('machine.backup.exceptionEdit')} · ${about}`} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Labelled label={t('machine.backup.snapshots')}>
          {(id) => (
            <input
              id={id}
              value={snapshots}
              placeholder={shared(
                guests.map((each) => own(each.snapshots_exception, each.snapshots)),
              )}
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
              placeholder={shared(guests.map((each) => own(each.backup_exception, each.backup)))}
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
          <button
            type="submit"
            className={primaryButton}
            disabled={!valid || unchanged || save.isPending}
          >
            {t('machine.backup.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** A dataset given to the rule or changed in it, copied with everything below it but what is left
 * out; one that overlaps another of the rule's is not offered. Several share only their interval. */
function DatasetForm({
  rule,
  edited,
  onClose,
  done,
}: {
  rule: BackupRule;
  /** The rule's datasets being changed, none for a new one. */
  edited: BackupDataset[];
  onClose: () => void;
  done: () => void;
}) {
  const { t, formatNumber } = useI18n();
  const datasets = useDatasets();
  const given = rule.datasets ?? [];
  const [name, setName] = useState(edited.length === 1 ? edited[0].name : '');
  const [interval, setInterval] = useState(shared(edited.map((each) => each.interval ?? '')));
  const [exclude, setExclude] = useState(edited.length === 1 ? (edited[0].exclude ?? []) : []);
  const save = useDatasetWrite(rule, done);
  const offered = (datasets.data ?? []).filter(
    (each) => each.type === 'filesystem' && !each.guests,
  );
  const free = offered.filter(
    (each) => !given.some((one) => within(each.name, one.name) || within(one.name, each.name)),
  );
  const below = offered
    .map((each) => each.name)
    .filter((each) => name && each !== name && within(each, name));
  const several = edited.length > 1;
  const unchanged =
    edited.length > 0 &&
    edited.every(
      (each) =>
        (each.interval ?? '') === interval &&
        (several || same([...(each.exclude ?? [])].sort(), [...exclude].sort())),
    );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const changed = (each: BackupDataset): BackupDataset => ({
      name: each.name,
      ...(interval && { interval }),
      ...(several ? each.exclude && { exclude: each.exclude } : exclude.length > 0 && { exclude }),
    });
    save.mutate(
      edited.length > 0
        ? given.map((each) => (edited.includes(each) ? changed(each) : each))
        : [...given, changed({ name })],
    );
  };
  const heading =
    edited.length === 0
      ? t('machine.backup.datasetAdd')
      : `${t('machine.backup.coveredEdit')} · ${several ? formatNumber(edited.length) : name}`;
  return (
    <Modal heading={heading} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        {edited.length === 0 && (
          <Picker
            label={t('machine.backup.dataset')}
            value={name}
            options={[
              ['', '—'],
              ...free.map(
                (each) =>
                  [each.name, [titleOf(each), each.name].filter(Boolean).join(' · ')] as const,
              ),
            ]}
            onChange={(chosen) => {
              setName(chosen);
              setExclude([]);
            }}
          />
        )}
        <Picker
          label={t('machine.backup.every')}
          value={interval}
          options={[
            ['', t('machine.backup.nightly')],
            ...[...new Set([...INTERVALS, interval])]
              .filter(Boolean)
              .map((each) => [each, each] as const),
          ]}
          onChange={setInterval}
        />
        {!several && below.length > 0 && (
          <fieldset className="flex flex-col gap-1 text-sm">
            <legend className="mb-1 text-muted">{t('machine.backup.exclude')}</legend>
            {below.map((each) => {
              const above = exclude.some((one) => one !== each && within(each, one));
              return (
                <label key={each} className="flex items-center gap-2 font-mono text-xs">
                  <input
                    type="checkbox"
                    checked={above || exclude.includes(each)}
                    disabled={above}
                    onChange={(event) =>
                      setExclude(
                        event.target.checked
                          ? [...exclude.filter((one) => !within(one, each)), each]
                          : exclude.filter((one) => one !== each),
                      )
                    }
                  />
                  {each.slice(name.length + 1)}
                </label>
              );
            })}
          </fieldset>
        )}
        <Failure error={save.error ?? datasets.error} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <button
            type="submit"
            className={primaryButton}
            disabled={(!several && !name) || unchanged || save.isPending}
          >
            {t('machine.backup.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
