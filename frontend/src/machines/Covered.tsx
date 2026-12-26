import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ChoiceList, type RowAction } from '../choice';
import { useChoice } from '../choosing';
import { Cancel, ConfirmDialog, Labelled, Modal, Picker } from '../dialogs';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { BACKUP_EVERY, guestPath, KEEPS, olderKeep, useDatasets, useMachineWrite } from './api';
import type {
  BackupDataset,
  BackupRule,
  BackupStatus,
  Coverage,
  DatasetCoverage,
  Keep,
} from './contract';
import { LastCopy, Policy } from './Backups';
import { titleOf } from './names';
import { Failure, table } from './parts';
import { useFormats, useEvery, useGuestShown, useKeeps, when } from './words';
import { same } from '../same';
import { Button, Check, IconButton, Input, LinkButton, Status, TextLink, Wide } from '../controls';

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
  const keeps = useKeeps();
  const every = useEvery();
  const guestShown = useGuestShown();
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
      disabled:
        guestsOf(on).length > 0
          ? datasetsOf(on).length > 0 || guestsOf(on).some((each) => olderKeep(each.snapshots))
          : locked,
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
        <IconButton
          disabled={locked}
          onClick={() => setAdding(true)}
          label={t('machine.backup.datasetAdd')}
        >
          <Plus size={16} aria-hidden />
        </IconButton>
      }
    >
      <Failure error={remove.error} />
      {items.length > 0 && (
        <Wide>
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
                    <TextLink
                      {...opener}
                      to={`../guests/${encodeURIComponent(each.guest.guest)}`}
                      relative="path"
                    >
                      {guestShown(each.guest.guest)}
                    </TextLink>
                  </td>
                  <td>
                    <Policy
                      said={keeps(each.guest.snapshots)}
                      exception={each.guest.snapshots_exception}
                      error={each.guest.snapshots_error}
                    />
                  </td>
                  <td>
                    <Policy
                      said={every(each.guest.backup)}
                      exception={each.guest.backup_exception}
                    />
                  </td>
                  <td>
                    <LastCopy coverage={each.guest} ruled />
                  </td>
                  <td>{format.date(when(each.guest.next_at))}</td>
                </>
              ) : (
                <>
                  <td>
                    <LinkButton
                      {...opener}
                      onClick={(event) => {
                        opener.onClick(event);
                        if (!event.defaultPrevented && !locked) setEditing([each]);
                      }}
                    >
                      <DatasetName name={each.dataset.name} />
                    </LinkButton>
                  </td>
                  <td>—</td>
                  <td>{every(each.dataset.interval ?? '')}</td>
                  <td>
                    {each.dataset.last?.error ? (
                      <span className="inline-flex items-center gap-1">
                        <Status
                          state="critical"
                          size={14}
                          label={`${t('machine.backup.failed')}: ${each.dataset.last.error}`}
                        />
                        {format.date(each.dataset.last.tried_at)}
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
        </Wide>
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

/** A policy all of them have, null where they differ. */
const sharedKeep = (keeps: (Keep | null)[]) =>
  keeps.every((each) => same(each, keeps[0])) ? (keeps[0] ?? null) : null;

/** A policy's tiers as the form holds them, a blank one taking none. */
type KeepDraft = Record<(typeof KEEPS)[number], string>;

const drafted = (keep: Keep | null) =>
  Object.fromEntries(KEEPS.map((each) => [each, keep ? String(keep[each]) : ''])) as KeepDraft;

/** The policy a draft gives, null with every tier blank: the guest's class's then. */
const keptOf = (draft: KeepDraft): Keep | null =>
  KEEPS.every((each) => draft[each].trim() === '')
    ? null
    : {
        hourly: Number(draft.hourly || 0),
        daily: Number(draft.daily || 0),
        weekly: Number(draft.weekly || 0),
        monthly: Number(draft.monthly || 0),
      };

/** The exception of guests to their classes, the same for all of them. The snapshot policy is
 * sent only once changed, so one the machine cannot read is never replaced by the class's. */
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
  const guestShown = useGuestShown();
  const own = guests.map((each) =>
    each.snapshots_exception && !olderKeep(each.snapshots) ? each.snapshots : null,
  );
  const classed = sharedKeep(
    guests.map((each) =>
      each.snapshots_exception || olderKeep(each.snapshots) ? null : each.snapshots,
    ),
  );
  const [keep, setKeep] = useState(drafted(sharedKeep(own)));
  const [touched, setTouched] = useState(false);
  const [every, setEvery] = useState(
    shared(guests.map((each) => (each.backup_exception ? each.backup : ''))),
  );
  const save = useMachineWrite(
    (api, body: object) =>
      Promise.all(guests.map((each) => api.send('PUT', `${guestPath(each.guest)}/backup`, body))),
    done,
  );
  const kept = keptOf(keep);
  const valid =
    (every.trim() === '' || BACKUP_EVERY.test(every.trim())) &&
    KEEPS.every((each) => /^\d*$/.test(keep[each].trim()));
  const unchanged = guests.every(
    (each, index) =>
      (!touched || same(own[index], kept)) &&
      (each.backup_exception ? each.backup : '') === every.trim(),
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) save.mutate({ backup: every.trim(), ...(touched && { snapshots: kept }) });
  };
  const classOf = (is: boolean, value: string) => (is ? '' : value);
  const about =
    guests.length === 1
      ? guestShown(guests[0].guest)
      : `${t('machine.page.guests')}: ${formatNumber(guests.length)}`;
  return (
    <Modal heading={`${t('machine.backup.exceptionEdit')} · ${about}`} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {KEEPS.map((each) => (
            <Labelled
              key={each}
              label={`${t('machine.backup.snapshots')} · ${t(`machine.backup.keep.${each}`)}`}
            >
              {(id) => (
                <Input
                  id={id}
                  type="number"
                  min={0}
                  value={keep[each]}
                  placeholder={classed ? String(classed[each]) : undefined}
                  aria-invalid={!/^\d*$/.test(keep[each].trim())}
                  onChange={(event) => {
                    setTouched(true);
                    setKeep((old) => ({ ...old, [each]: event.target.value }));
                  }}
                />
              )}
            </Labelled>
          ))}
        </div>
        <Labelled label={t('machine.backup.every')}>
          {(id) => (
            <Input
              id={id}
              value={every}
              placeholder={shared(
                guests.map((each) => classOf(each.backup_exception, each.backup)),
              )}
              onChange={(event) => setEvery(event.target.value)}
              aria-invalid={!(every.trim() === '' || BACKUP_EVERY.test(every.trim()))}
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
            />
          )}
        </Labelled>
        <Failure error={save.error} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <Button tone="primary" type="submit" disabled={!valid || unchanged || save.isPending}>
            {t('machine.backup.save')}
          </Button>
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
                <Check
                  key={each}
                  className="font-mono text-xs"
                  label={each.slice(name.length + 1)}
                  checked={above || exclude.includes(each)}
                  disabled={above}
                  onChange={(checked) =>
                    setExclude(
                      checked
                        ? [...exclude.filter((one) => !within(one, each)), each]
                        : exclude.filter((one) => one !== each),
                    )
                  }
                />
              );
            })}
          </fieldset>
        )}
        <Failure error={save.error ?? datasets.error} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <Button
            tone="primary"
            type="submit"
            disabled={(!several && !name) || unchanged || save.isPending}
          >
            {t('machine.backup.save')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
