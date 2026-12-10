import { Play } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ChoiceList, useChoice, type RowAction } from '../choice';
import { Cancel, ConfirmDialog, Labelled, Modal } from '../dialogs';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { button, field, iconButton, primaryButton } from '../styles';
import {
  standbyPath,
  STARTS,
  useMachineApi,
  useMachineWrite,
  useStandbyCopies,
  useStandbys,
  useTargets,
  type Standby,
  type StandbyCopy,
} from './api';
import { card, Fact, Facts, Failure, Loaded, Pill, table, useFormats } from './parts';

/** 1m to 59m or 1h to 24h, as the agent takes it. */
export const STANDBY_INTERVAL = /^(?:[1-9]|[1-5]\d)m$|^(?:[1-9]|1\d|2[0-4])h$/;

/** Marks a guest the machine keeps stopped, the reason in its title. */
export function Held({ reason }: { reason: string }) {
  const { t } = useI18n();
  return (
    <span title={reason}>
      <Pill tone="bad">{t('machine.standby.held')}</Pill>
    </span>
  );
}

/** A guest's standby: where its copy is kept, how the last pass went and how the copy comes up. */
export function GuestStandby({ guest }: { guest: string }) {
  const { t } = useI18n();
  const format = useFormats();
  const standbys = useStandbys();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const remove = useMachineWrite(
    (api) => api.send('DELETE', standbyPath(guest)),
    () => setRemoving(false),
  );
  return (
    <Loaded query={standbys}>
      {(all) => {
        const standby = all.find((each) => each.guest === guest);
        return (
          <section className={card} aria-label={t('machine.standby')}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold">
                {t('machine.standby')}
                {standby?.held && <Held reason={standby.held} />}
              </h2>
              <div className="flex flex-wrap gap-2">
                {standby && (
                  <button type="button" className={button} onClick={() => setRemoving(true)}>
                    {t('machine.standby.remove')}
                  </button>
                )}
                <button type="button" className={button} onClick={() => setEditing(true)}>
                  {t('machine.standby.edit')}
                </button>
              </div>
            </div>
            {standby && (
              <Facts>
                <Fact label="machine.standby.target">{standby.target}</Fact>
                <Fact label="machine.standby.interval">{standby.interval}</Fact>
                <Fact label="machine.standby.start">
                  {t(`machine.standby.start.${standby.start}`)}
                </Fact>
                <Fact label="machine.standby.last">
                  {standby.last_ok ? (
                    <>
                      {format.age(standby.last_ok)}
                      <span className="block text-xs text-muted">
                        {format.date(standby.last_ok)}
                      </span>
                    </>
                  ) : (
                    '—'
                  )}
                  {standby.error && (
                    <span className="block text-xs text-danger">{standby.error}</span>
                  )}
                </Fact>
                {standby.copy && (
                  <Fact label="machine.standby.copy">
                    {t(`machine.standby.copy.${standby.copy}`)}
                  </Fact>
                )}
                {standby.held && <Fact label="machine.standby.heldWhy">{standby.held}</Fact>}
              </Facts>
            )}
            {editing && (
              <EditStandby guest={guest} standby={standby} onClose={() => setEditing(false)} />
            )}
            {removing && (
              <ConfirmDialog
                heading={t('machine.standby.remove')}
                confirmLabel={t('machine.standby.remove')}
                onClose={() => setRemoving(false)}
                onConfirm={() => remove.mutate(undefined)}
              >
                {guest}
                <Failure error={remove.error} />
              </ConfirmDialog>
            )}
          </section>
        );
      }}
    </Loaded>
  );
}

function EditStandby({
  guest,
  standby,
  onClose,
}: {
  guest: string;
  standby: Standby | undefined;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const targets = useTargets();
  const [target, setTarget] = useState(standby?.target ?? '');
  const [interval, setInterval] = useState(standby?.interval ?? '1h');
  const [start, setStart] = useState(standby?.start ?? 'manual');
  const save = useMachineWrite(
    (api, body: object) => api.send('PUT', standbyPath(guest), body),
    onClose,
  );
  const names = targets.data?.map((each) => each.name) ?? [];
  if (standby && !names.includes(standby.target)) names.push(standby.target);
  const chosen = target || names[0] || '';
  const valid = chosen !== '' && STANDBY_INTERVAL.test(interval.trim());
  const unchanged =
    !!standby &&
    chosen === standby.target &&
    interval.trim() === standby.interval &&
    start === standby.start;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    save.mutate({
      target: chosen,
      interval: interval.trim(),
      start,
      ...(standby?.networks && { networks: standby.networks }),
      ...(standby?.on_start && { on_start: standby.on_start }),
    });
  };
  return (
    <Modal heading={`${t('machine.standby.edit')} · ${guest}`} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Labelled label={t('machine.standby.target')}>
          {(id) => (
            <select
              id={id}
              value={chosen}
              onChange={(event) => setTarget(event.target.value)}
              className={field}
            >
              {names.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </Labelled>
        <Labelled label={t('machine.standby.interval')}>
          {(id) => (
            <input
              id={id}
              value={interval}
              onChange={(event) => setInterval(event.target.value)}
              aria-invalid={!STANDBY_INTERVAL.test(interval.trim())}
              autoComplete="off"
              spellCheck={false}
              className={`${field} font-mono`}
            />
          )}
        </Labelled>
        <Labelled label={t('machine.standby.start')}>
          {(id) => (
            <select
              id={id}
              value={start}
              onChange={(event) => setStart(event.target.value as (typeof STARTS)[number])}
              className={field}
            >
              {STARTS.map((each) => (
                <option key={each} value={each}>
                  {t(`machine.standby.start.${each}`)}
                </option>
              ))}
            </select>
          )}
        </Labelled>
        <Failure error={targets.error} />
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

/** The copies of other machines' guests kept here; none, no section. A copy starts by hand only on
 * the machine's own page, never through Ponistra. */
export function StandbyCopies() {
  const copies = useStandbyCopies();
  if (!copies.data?.length) return <Failure error={copies.error} />;
  return <CopyTable copies={copies.data} />;
}

function CopyTable({ copies }: { copies: StandbyCopy[] }) {
  const { t } = useI18n();
  const format = useFormats();
  const api = useMachineApi();
  const choice = useChoice(copies.map((copy) => copy.guest));
  const start = useMachineWrite((api, guest: string) =>
    api.send('POST', `/v1/transfer/copies/${encodeURIComponent(guest)}/start`, {}),
  );
  const startable = !api.throughPonistra;
  const actionsOf = (on: StandbyCopy[]): RowAction[] =>
    startable
      ? [
          {
            icon: Play,
            label: t('machine.standby.startCopy'),
            disabled: start.isPending || on.length !== 1 || !!on[0].refused,
            onSelect: () => start.mutate(on[0].guest),
          },
        ]
      : [];
  return (
    <Headed heading={t('machine.standby.copies')}>
      <Failure error={start.error} />
      <div className="overflow-x-auto">
        <ChoiceList
          items={copies}
          idOf={(copy) => copy.guest}
          choice={choice}
          label={t('machine.standby.copies')}
          shape="table"
          className={table}
          head={
            <>
              <th>{t('machine.guest')}</th>
              <th>{t('machine.standby.source')}</th>
              <th>{t('machine.standby.age')}</th>
              <th>{t('machine.standby.sourceState')}</th>
              <th>{t('machine.standby.start')}</th>
              <th>{t('machine.state')}</th>
              {startable && (
                <th>
                  <span className="sr-only">{t('machine.actions')}</span>
                </th>
              )}
            </>
          }
          actions={actionsOf}
        >
          {(copy, { opener, choosing }) => (
            <>
              <td>
                <span {...opener} tabIndex={0} className="font-medium">
                  {copy.guest}
                </span>
              </td>
              <td>{copy.source}</td>
              <td>
                {format.age(copy.at)}
                <span className="block text-xs text-muted">{format.date(copy.at)}</span>
              </td>
              <td>
                {copy.source_answers === undefined ? (
                  '—'
                ) : (
                  <Pill tone={copy.source_answers ? 'ok' : 'bad'}>
                    {t(copy.source_answers ? 'machine.standby.answers' : 'machine.standby.silent')}
                  </Pill>
                )}
                {copy.source_heard && (
                  <span className="block text-xs text-muted">{format.age(copy.source_heard)}</span>
                )}
              </td>
              <td>{t(`machine.standby.start.${copy.start}`)}</td>
              <td>
                {copy.running ? (
                  <Pill tone="ok">{t('machine.standby.copy.runs')}</Pill>
                ) : (
                  <Pill tone="quiet">{t('machine.standby.copy.stopped')}</Pill>
                )}
                {copy.held && <Held reason={copy.held} />}
                {copy.start_error && (
                  <span className="block text-xs text-danger">{copy.start_error}</span>
                )}
              </td>
              {startable && (
                <td className="text-right whitespace-nowrap">
                  {!choosing && (
                    <button
                      type="button"
                      className={iconButton}
                      disabled={start.isPending || !!copy.refused || copy.running}
                      title={copy.refused}
                      onClick={() => start.mutate(copy.guest)}
                    >
                      {t('machine.standby.startCopy')}
                    </button>
                  )}
                  {copy.refused && <span className="block text-xs text-muted">{copy.refused}</span>}
                </td>
              )}
            </>
          )}
        </ChoiceList>
      </div>
    </Headed>
  );
}
