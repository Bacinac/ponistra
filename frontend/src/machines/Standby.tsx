import { Link2, Pencil, Play, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ActionButtons, ChoiceList, type ChoiceRow, type RowAction } from '../choice';
import { useChoice } from '../choosing';
import { Cancel, ConfirmDialog, Labelled, Modal } from '../dialogs';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import {
  joined,
  standbyPath,
  STARTS,
  unsupported,
  targetPath,
  useGuest,
  useGuests,
  useMachineApi,
  useMachineWrite,
  useOffered,
  useStandbyCopies,
  useStandbys,
  useTargets,
  type Keeper,
  type Offered,
} from './api';
import type { Standby, StandbyCopy, StandbyMode, Target } from './contract';
import { Fact, Facts, Failure, Loaded, Problem, table } from './parts';
import { useFormats } from './words';
import { Button, IconButton, Input, Select, Status, TextLink, Wide } from '../controls';
import { shown } from './names';

/** 1m to 59m or 1h to 24h, as the agent takes it. */
const STANDBY_INTERVAL = /^(?:[1-9]|[1-5]\d)m$|^(?:[1-9]|1\d|2[0-4])h$/;

/** Marks a guest the machine keeps stopped, the reason in its title. */
export function Held({ reason }: { reason: string }) {
  const { t } = useI18n();
  return <Status state="warning" label={`${t('machine.standby.held')}: ${reason}`} />;
}

/** What each guest of the machine goes by, one the list does not hold by its own name. */
function useGuestNames() {
  const guests = useGuests();
  return (name: string) => shown(guests.data?.find((each) => each.name === name) ?? { name });
}

/** A guest's standby: where its copy is kept, how the last pass went and how the copy comes up. */
export function GuestStandby({ guest }: { guest: string }) {
  const { t } = useI18n();
  const format = useFormats();
  const standbys = useStandbys();
  const named = shown(useGuest(guest).data ?? { name: guest });
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const remove = useMachineWrite(
    (api) => api.send('DELETE', standbyPath(guest)),
    () => setRemoving(false),
  );
  const [returning, setReturning] = useState(false);
  const back = useMachineWrite(
    (api) => api.send('POST', `${standbyPath(guest)}/return`, {}),
    () => setReturning(false),
  );
  return (
    <Loaded query={standbys}>
      {(all) => {
        const standby = all.find((each) => each.guest === guest);
        // The copy is the guest by now, and only a return makes the one here the guest again.
        const away = standby?.copy === 'runs' || standby?.copy === 'ran';
        return (
          <Headed
            heading={t('machine.standby')}
            action={
              <div className="flex flex-wrap gap-2">
                {away && (
                  <Button disabled={back.isPending} onClick={() => setReturning(true)}>
                    {t('machine.standby.return')}
                  </Button>
                )}
                {standby && (
                  <IconButton onClick={() => setRemoving(true)} label={t('machine.standby.remove')}>
                    <Trash2 size={16} aria-hidden />
                  </IconButton>
                )}
                <IconButton onClick={() => setEditing(true)} label={t('machine.standby.edit')}>
                  <Pencil size={16} aria-hidden />
                </IconButton>
              </div>
            }
          >
            {standby?.held && (
              <div>
                <Held reason={standby.held} />
              </div>
            )}
            {standby && (
              <Facts>
                <Fact label="machine.standby.target">{standby.target}</Fact>
                <Fact label="machine.standby.interval">{standby.interval}</Fact>
                <Fact label="machine.standby.start">
                  {t(`machine.standby.start.${standby.start === 'auto' ? 'auto' : 'manual'}`)}
                </Fact>
                {standby.return !== undefined && (
                  <Fact label="machine.standby.comeback">
                    {t(`machine.standby.start.${standby.return || 'auto'}`)}
                  </Fact>
                )}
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
                  {standby.error && <Status state="critical" label={standby.error} />}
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
              <EditStandby
                guest={guest}
                named={named}
                standby={standby}
                onClose={() => setEditing(false)}
              />
            )}
            {unsupported(back.error) ? (
              <Problem message={t('machine.standby.returnOutdated')} />
            ) : (
              <Failure error={back.error} />
            )}
            {returning && (
              <ConfirmDialog
                heading={`${t('machine.standby.return')}: ${named}`}
                confirmLabel={t('machine.standby.return')}
                onClose={() => setReturning(false)}
                onConfirm={() => back.mutate(undefined)}
              >
                {t('machine.standby.returnText')}
              </ConfirmDialog>
            )}
            {removing && (
              <ConfirmDialog
                heading={t('machine.standby.remove')}
                confirmLabel={t('machine.standby.remove')}
                onClose={() => setRemoving(false)}
                onConfirm={() => remove.mutate(undefined)}
              >
                {named}
                <Failure error={remove.error} />
              </ConfirmDialog>
            )}
          </Headed>
        );
      }}
    </Loaded>
  );
}

/** The servers Ponistra offers that this machine has not joined yet. */
function useUnjoined(targets: Target[] | undefined): Offered[] {
  const offered = useOffered();
  const names = new Set(targets?.map((each) => each.name));
  return offered.data?.filter((each) => !names.has(each.name)) ?? [];
}

function Token({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useI18n();
  return (
    <Labelled label={t('machine.transfer.tokenGiven')}>
      {(id) => (
        <Input
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
      )}
    </Labelled>
  );
}

function EditStandby({
  guest,
  named,
  standby,
  onClose,
}: {
  guest: string;
  named: string;
  standby: Standby | undefined;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const local = !useMachineApi().targets;
  const targets = useTargets();
  const unjoined = useUnjoined(targets.data);
  const [target, setTarget] = useState(standby?.target ?? '');
  const [token, setToken] = useState('');
  const [interval, setInterval] = useState(standby?.interval ?? '1h');
  const [start, setStart] = useState(standby?.start ?? 'manual');
  // An agent before the setting gives no `return` and takes none.
  const returns = !standby || standby.return !== undefined;
  const [comeback, setComeback] = useState<StandbyMode>(standby?.return || 'auto');
  const save = useMachineWrite(
    async (api, { keeper, ...body }: { keeper?: Keeper; [field: string]: unknown }) =>
      api.send('PUT', standbyPath(guest), {
        ...body,
        ...(keeper && { target: (await joined(api, keeper)).name }),
      }),
    onClose,
  );
  const names = targets.data?.map((each) => each.name) ?? [];
  if (standby && !names.includes(standby.target)) names.push(standby.target);
  // On the machine's own page the first keeper is joined here, by its token.
  const tokened = local && targets.isSuccess && names.length === 0;
  const chosen = target || names[0] || unjoined[0]?.name || '';
  const computer = names.includes(chosen)
    ? undefined
    : unjoined.find((each) => each.name === chosen)?.id;
  const keeper = tokened ? { token: token.trim() } : computer ? { computer } : undefined;
  const valid =
    (tokened ? token.trim() !== '' : chosen !== '') && STANDBY_INTERVAL.test(interval.trim());
  const unchanged =
    !!standby &&
    chosen === standby.target &&
    interval.trim() === standby.interval &&
    start === standby.start &&
    (!returns || comeback === (standby.return || 'auto'));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    save.mutate({
      keeper,
      target: chosen,
      interval: interval.trim(),
      start,
      ...(returns && { return: comeback }),
      ...(standby?.networks && { networks: standby.networks }),
      ...(standby?.on_start && { on_start: standby.on_start }),
    });
  };
  return (
    <Modal heading={`${t('machine.standby.edit')} · ${named}`} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        {tokened ? (
          <Token value={token} onChange={setToken} />
        ) : (
          <Labelled label={t('machine.standby.target')}>
            {(id) => (
              <Select id={id} value={chosen} onChange={(event) => setTarget(event.target.value)}>
                {[...names, ...unjoined.map((each) => each.name)].map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </Select>
            )}
          </Labelled>
        )}
        <Labelled label={t('machine.standby.interval')}>
          {(id) => (
            <Input
              id={id}
              value={interval}
              onChange={(event) => setInterval(event.target.value)}
              aria-invalid={!STANDBY_INTERVAL.test(interval.trim())}
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
            />
          )}
        </Labelled>
        <Labelled label={t('machine.standby.start')}>
          {(id) => (
            <Select
              id={id}
              value={start}
              onChange={(event) => setStart(event.target.value as StandbyMode)}
            >
              {STARTS.map((each) => (
                <option key={each} value={each}>
                  {t(`machine.standby.start.${each}`)}
                </option>
              ))}
            </Select>
          )}
        </Labelled>
        <Labelled label={t('machine.standby.comeback')}>
          {(id) => (
            <Select
              id={id}
              value={comeback}
              disabled={!returns}
              onChange={(event) => setComeback(event.target.value as StandbyMode)}
            >
              {STARTS.map((each) => (
                <option key={each} value={each}>
                  {t(`machine.standby.start.${each}`)}
                </option>
              ))}
            </Select>
          )}
        </Labelled>
        {!returns && <Problem message={t('machine.standby.comebackOutdated')} />}
        <Failure error={targets.error} />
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

/** A machine keeping copies, by the title of the server Ponistra links it to, or by its host name
 * where Ponistra does not offer it (the machine's own page). */
function TargetName({
  name,
  server,
  opener,
}: {
  name: string;
  server: Offered | undefined;
  opener: ChoiceRow['opener'];
}) {
  if (!server)
    return (
      <span {...opener} tabIndex={0} className="font-medium">
        {name}
      </span>
    );
  return (
    <TextLink {...opener} to={`/computers/${server.id}`}>
      {server.title || server.name}
    </TextLink>
  );
}

/** The machines that keep standby copies of this one's guests: joined here, and removed once no
 * guest's standby is on them. Through Ponistra one is chosen among the servers it offers; on the
 * machine's own page it is named by the token of its Receive guests. */
export function StandbyTargets() {
  const { t } = useI18n();
  const format = useFormats();
  const local = !useMachineApi().targets;
  const targets = useTargets();
  const standbys = useStandbys();
  const offered = useOffered();
  const unjoined = useUnjoined(targets.data);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [left, setLeft] = useState<string | null>(null);
  const remove = useMachineWrite(
    (api, name: string) =>
      api.send<{ trust_left?: string } | undefined>('DELETE', targetPath(name)),
    (answer) => {
      setRemoving(null);
      setLeft(answer?.trust_left ?? null);
    },
  );
  const kept = targets.data ?? [];
  const choice = useChoice(kept.map((each) => each.name));
  const guestName = useGuestNames();
  const guestsOn = (name: string) =>
    standbys.data?.filter((each) => each.target === name).map((each) => each.guest);
  const actionsOf = (on: Target[]): RowAction[] => [
    {
      icon: Trash2,
      label: t('machine.standby.removeTarget'),
      // While a guest's standby is on it the machine refuses (409); its guests stand in the row.
      disabled: on.length !== 1 || guestsOn(on[0].name)?.length !== 0,
      onSelect: () => setRemoving(on[0].name),
    },
  ];
  return (
    <Headed
      heading={t('machine.standby.targets')}
      action={
        <IconButton
          disabled={!local && unjoined.length === 0}
          onClick={() => setAdding(true)}
          label={t('machine.standby.addTarget')}
        >
          <Link2 size={16} aria-hidden />
        </IconButton>
      }
    >
      <Failure error={targets.error} />
      <Problem message={left && `${t('machine.standby.trustLeft')} ${left}`} />
      {kept.length > 0 && (
        <Wide>
          <ChoiceList
            items={kept}
            idOf={(each) => each.name}
            choice={choice}
            label={t('machine.standby.targets')}
            shape="table"
            className={table}
            head={
              <>
                <th>{t('machine.machine')}</th>
                <th>{t('machine.standby.joined')}</th>
                <th>{t('machine.guests')}</th>
                <th>
                  <span className="sr-only">{t('machine.actions')}</span>
                </th>
              </>
            }
            actions={actionsOf}
          >
            {(each, { opener, choosing }) => (
              <>
                <td>
                  <TargetName
                    name={each.name}
                    server={offered.data?.find((one) => one.name === each.name)}
                    opener={opener}
                  />
                </td>
                <td className="whitespace-nowrap">{format.date(each.joined_at)}</td>
                <td>{guestsOn(each.name)?.map(guestName).join(', ') || '—'}</td>
                <td className="pr-0! text-right whitespace-nowrap">
                  {!choosing && <ActionButtons actions={actionsOf([each])} />}
                </td>
              </>
            )}
          </ChoiceList>
        </Wide>
      )}
      {adding && <AddTarget unjoined={unjoined} onClose={() => setAdding(false)} />}
      {removing && (
        <ConfirmDialog
          heading={t('machine.standby.removeTarget')}
          confirmLabel={t('machine.standby.removeTarget')}
          onClose={() => setRemoving(null)}
          onConfirm={() => remove.mutate(removing)}
        >
          {removing}
          <Failure error={remove.error} />
        </ConfirmDialog>
      )}
    </Headed>
  );
}

function AddTarget({ unjoined, onClose }: { unjoined: Offered[]; onClose: () => void }) {
  const { t } = useI18n();
  const local = !useMachineApi().targets;
  const [computer, setComputer] = useState(unjoined[0]?.id ?? '');
  const [token, setToken] = useState('');
  const add = useMachineWrite((api, keeper: Keeper) => joined(api, keeper), onClose);
  const keeper = local ? { token: token.trim() } : { computer };
  const valid = local ? token.trim() !== '' : computer !== '';
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) add.mutate(keeper);
  };
  return (
    <Modal heading={t('machine.standby.addTarget')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        {local ? (
          <Token value={token} onChange={setToken} />
        ) : (
          <Labelled label={t('machine.standby.target')}>
            {(id) => (
              <Select
                id={id}
                value={computer}
                onChange={(event) => setComputer(event.target.value)}
              >
                {unjoined.map((each) => (
                  <option key={each.id} value={each.id}>
                    {each.name}
                  </option>
                ))}
              </Select>
            )}
          </Labelled>
        )}
        <Failure error={add.error} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <Button tone="primary" type="submit" disabled={!valid || add.isPending}>
            {t('machine.import.add')}
          </Button>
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
  const guestName = useGuestNames();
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
            disabled: start.isPending || on.length !== 1 || !!on[0].refused || on[0].running,
            onSelect: () => start.mutate(on[0].guest),
          },
        ]
      : [];
  return (
    <Headed heading={t('machine.standby.copies')}>
      <Failure error={start.error} />
      <Wide>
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
              <th>{t('machine.standby.comeback')}</th>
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
                  {guestName(copy.guest)}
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
                  <Status
                    state={copy.source_answers ? 'ok' : 'unreachable'}
                    label={[
                      t(copy.source_answers ? 'machine.standby.answers' : 'machine.standby.silent'),
                      copy.source_heard && format.age(copy.source_heard),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  />
                )}
              </td>
              <td>{t(`machine.standby.start.${copy.start}`)}</td>
              <td>
                {copy.return === undefined
                  ? '—'
                  : t(`machine.standby.start.${copy.return || 'auto'}`)}
              </td>
              <td>
                <span className="inline-flex items-center gap-1.5">
                  <Status
                    state={copy.start_error ? 'critical' : copy.running ? 'running' : 'stopped'}
                    label={[
                      t(
                        copy.running ? 'machine.standby.copy.runs' : 'machine.standby.copy.stopped',
                      ),
                      copy.start_error,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  />
                  {copy.held && <Held reason={copy.held} />}
                </span>
              </td>
              {startable && (
                <td className="pr-0! text-right whitespace-nowrap">
                  {!choosing && <ActionButtons actions={actionsOf([copy])} />}
                  {copy.refused && <span className="block text-xs text-muted">{copy.refused}</span>}
                </td>
              )}
            </>
          )}
        </ChoiceList>
      </Wide>
    </Headed>
  );
}
