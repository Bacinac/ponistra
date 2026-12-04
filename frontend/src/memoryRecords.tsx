import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Pencil, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { deleteJson, getJson, patchJson, postJson } from './api';
import { ChoiceList, useChoice, type ChoiceRow, type RowAction } from './choice';
import { Cancel, ConfirmDialog, Modal, NumberField, Picker } from './dialogs';
import { formatSize } from './explorer';
import { Loading } from './frame';
import { Headed } from './headed';
import { useI18n } from './i18n';
import type { MessageKey } from './i18n/hr';
import { button, dangerButton, field, primaryButton } from './styles';
import { errorMessage } from './tree';

type Grade = 'rule' | 'fact';
type Load = 'always' | 'topic' | 'demand';
type Sensitivity = 'public' | 'internal' | 'secret';
type Origin = 'owner' | 'agent' | 'import';

interface Scope {
  key: string;
  kind: 'general' | 'host' | 'project';
  title: string;
  folder: string;
  published: boolean;
  records: number;
}

interface MemoryRecord {
  id: number;
  scope: string;
  name: string;
  grade: Grade;
  load: Load;
  kind: string;
  hook: string;
  body: string;
  why: string;
  how: string;
  priority: number;
  sensitivity: Sensitivity;
  origin: Origin;
  said_on: string | null;
  cause: string;
  files: { path: string; bytes: number }[];
  held: boolean;
  whole: boolean;
  use: { served: number; fetched: number; last: string | null };
}

const SKILL = 'skill';
const GRADES: Record<Grade, MessageKey> = {
  rule: 'memory.grade.rule',
  fact: 'memory.grade.fact',
};
const LOADS: Record<Load, MessageKey> = {
  always: 'memory.load.always',
  topic: 'memory.load.topic',
  demand: 'memory.load.demand',
};
const SENSITIVITIES: Record<Sensitivity, MessageKey> = {
  public: 'memory.sensitivity.public',
  internal: 'memory.sensitivity.internal',
  secret: 'memory.sensitivity.secret',
};
const ORIGINS: Record<Origin, MessageKey> = {
  owner: 'memory.origin.owner',
  agent: 'memory.origin.agent',
  import: 'memory.origin.import',
};

function options<T extends string>(
  labels: Record<T, MessageKey>,
  t: (key: MessageKey) => string,
): (readonly [T, string])[] {
  return (Object.keys(labels) as T[]).map((each) => [each, t(labels[each])] as const);
}

function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['memory'] });
}

function RecordDialog({
  scope,
  record,
  onClose,
}: {
  scope: string;
  record?: MemoryRecord;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const refresh = useRefresh();
  const [name, setName] = useState('');
  const [grade, setGrade] = useState<Grade>(record?.grade ?? 'rule');
  const [load, setLoad] = useState<Load>(record?.load ?? 'always');
  const [hook, setHook] = useState(record?.hook ?? '');
  const [body, setBody] = useState(record?.body ?? '');
  const [why, setWhy] = useState(record?.why ?? '');
  const [how, setHow] = useState(record?.how ?? '');
  const [priority, setPriority] = useState(record?.priority ?? 0);
  const [sensitivity, setSensitivity] = useState<Sensitivity>(record?.sensitivity ?? 'internal');
  const [origin, setOrigin] = useState<Origin>(record?.origin ?? 'owner');
  const [saidOn, setSaidOn] = useState(record ? (record.said_on ?? '') : today());
  const [cause, setCause] = useState(record?.cause ?? '');
  const rule = grade === 'rule';
  const skill = record?.kind === SKILL;
  const origins = options(ORIGINS, t).filter(
    ([each]) => each !== 'import' || record?.origin === 'import',
  );
  const save = useMutation({
    mutationFn: () => {
      const given = {
        grade,
        load: rule ? load : 'always',
        hook: hook.trim(),
        body,
        why,
        how,
        priority,
        sensitivity,
        origin,
        said_on: saidOn || null,
        cause: cause.trim(),
      };
      return record
        ? patchJson(`/api/memory/records/${record.id}`, given)
        : postJson('/api/memory/records', { scope, name: name.trim(), ...given });
    },
    onSuccess: () => {
      void refresh();
      onClose();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <Modal heading={record ? record.name : t('memory.records.new')} wide onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        {!record && (
          <label className="flex flex-col gap-1 text-sm">
            {t('memory.records.name')}
            <input
              type="text"
              required
              maxLength={100}
              pattern="[a-z0-9][a-z0-9\-]*"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={`${field} font-mono`}
            />
          </label>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {!skill && (
            <Picker
              label={t('memory.records.grade')}
              value={grade}
              options={options(GRADES, t)}
              onChange={setGrade}
            />
          )}
          {rule && !skill && (
            <Picker
              label={t('memory.records.load')}
              value={load}
              options={options(LOADS, t)}
              onChange={setLoad}
            />
          )}
          <Picker
            label={t('memory.records.sensitivity')}
            value={sensitivity}
            options={options(SENSITIVITIES, t)}
            onChange={setSensitivity}
          />
        </div>
        <label className="flex flex-col gap-1 text-sm">
          {t('memory.records.hook')}
          <input
            type="text"
            required
            maxLength={skill ? 1024 : 300}
            value={hook}
            onChange={(event) => setHook(event.target.value)}
            className={field}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t('memory.records.body')}
          <textarea
            rows={6}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            className={`${field} font-mono text-sm`}
          />
        </label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            {t('memory.records.why')}
            <textarea
              rows={3}
              required={rule && !skill}
              value={why}
              onChange={(event) => setWhy(event.target.value)}
              className={field}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t('memory.records.how')}
            <textarea
              rows={3}
              value={how}
              onChange={(event) => setHow(event.target.value)}
              className={field}
            />
          </label>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <Picker
            label={t('memory.records.origin')}
            value={origin}
            options={origins}
            onChange={setOrigin}
          />
          <label className="flex flex-col gap-1 text-sm">
            {t('memory.records.saidOn')}
            <input
              type="date"
              max={today()}
              value={saidOn}
              onChange={(event) => setSaidOn(event.target.value)}
              className={field}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm sm:col-span-2">
            {t('memory.records.cause')}
            <input
              type="text"
              maxLength={300}
              value={cause}
              onChange={(event) => setCause(event.target.value)}
              className={field}
            />
          </label>
        </div>
        <div className="w-40">
          <NumberField
            label={t('memory.records.priority')}
            value={priority}
            min={-100}
            max={100}
            step={1}
            onChange={setPriority}
          />
        </div>
        {save.isError && <p className="text-sm text-danger">{errorMessage(save.error, t)}</p>}
        <div className="flex justify-end gap-2">
          <Cancel />
          <button type="submit" disabled={save.isPending} className={primaryButton}>
            {t(record ? 'tree.save' : 'tree.create')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function RecordRow({
  record,
  opener,
  onEdit,
  onRemove,
}: {
  record: MemoryRecord;
  opener: ChoiceRow['opener'];
  onEdit: () => void;
  onRemove: () => void;
}) {
  const { t, formatDay, formatDays, formatNumber } = useI18n();
  const [open, setOpen] = useState(false);
  const fixed = record.held || record.whole;
  const said = [
    t(ORIGINS[record.origin]),
    record.said_on ? formatDay(new Date(`${record.said_on}T12:00`)) : '',
    record.cause,
  ].filter(Boolean);
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <button
        type="button"
        aria-expanded={open}
        {...opener}
        onClick={(event) => {
          opener.onClick(event);
          if (!event.defaultPrevented) setOpen(!open);
        }}
        className="flex w-full min-w-0 items-baseline gap-2 text-left text-sm"
      >
        {open ? (
          <ChevronDown size={14} aria-hidden className="shrink-0 self-center" />
        ) : (
          <ChevronRight size={14} aria-hidden className="shrink-0 self-center" />
        )}
        <span className="w-20 shrink-0 text-muted">
          {t(record.kind === SKILL ? 'memory.records.skill' : GRADES[record.grade])}
        </span>
        <span className="shrink-0 font-mono text-xs">{record.name}</span>
        <span className="min-w-0 truncate">{record.hook}</span>
        <span className="ml-auto flex shrink-0 gap-2 text-xs">
          {record.held && <span className="text-muted">{t('memory.records.fromFiles')}</span>}
          {record.use.last ? (
            <span>
              {formatNumber(record.use.served + record.use.fetched)} ·{' '}
              {formatDays(record.use.last, record.use.last)}
            </span>
          ) : (
            <span className="text-muted">{t('memory.records.unused')}</span>
          )}
        </span>
      </button>
      {open && (
        <div className="mt-2 ml-5 flex flex-col gap-2 text-sm">
          <p className="text-muted">
            {[
              record.grade === 'rule' ? t(LOADS[record.load]) : '',
              t(SENSITIVITIES[record.sensitivity]),
              `${t('memory.records.priority')}: ${formatNumber(record.priority)}`,
              ...said,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {record.body && (
            <pre className="max-h-96 overflow-auto rounded bg-panel p-2 font-mono text-xs leading-5 whitespace-pre-wrap">
              {record.body}
            </pre>
          )}
          {record.why && (
            <p>
              <span className="text-muted">{t('memory.records.why')}:</span> {record.why}
            </p>
          )}
          {record.how && (
            <p>
              <span className="text-muted">{t('memory.records.how')}:</span> {record.how}
            </p>
          )}
          {record.files.length > 0 && (
            <div>
              <span className="text-muted">{t('memory.records.files')}:</span>
              <ul className="ml-4 list-disc">
                {record.files.map((file) => (
                  <li key={file.path}>
                    <span className="font-mono text-xs">{file.path}</span>{' '}
                    <span className="text-muted">{formatSize(file.bytes, formatNumber)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex gap-2">
            <button type="button" disabled={fixed} onClick={onEdit} className={button}>
              {t('memory.records.edit')}
            </button>
            <button type="button" disabled={fixed} onClick={onRemove} className={dangerButton}>
              {t('memory.records.remove')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const fixedRecord = (record: MemoryRecord) => record.held || record.whole;

function Listed({ scope }: { scope: string }) {
  const { t, formatNumber } = useI18n();
  const refresh = useRefresh();
  const query = useQuery({
    queryKey: ['memory', 'records', scope],
    queryFn: () =>
      getJson<{ records: MemoryRecord[] }>(
        `/api/memory/records?scope=${encodeURIComponent(scope)}`,
      ),
    retry: false,
  });
  const records = query.data?.records ?? [];
  const choice = useChoice(records.map((record) => record.id));
  const [editing, setEditing] = useState<MemoryRecord | null>(null);
  const [removing, setRemoving] = useState<MemoryRecord[] | null>(null);
  const removed = useMutation({
    mutationFn: (gone: MemoryRecord[]) =>
      Promise.all(gone.map((record) => deleteJson(`/api/memory/records/${record.id}`))),
    onSuccess: () => {
      setRemoving(null);
      choice.choose([]);
    },
    onSettled: refresh,
  });
  if (query.isPending) return <Loading />;
  if (query.isError) return <p className="text-sm text-danger">{errorMessage(query.error, t)}</p>;
  if (!records.length) return <p className="text-sm text-muted">{t('memory.records.none')}</p>;
  const actionsOf = (on: MemoryRecord[]): RowAction[] => [
    {
      icon: Pencil,
      label: t('memory.records.edit'),
      disabled: on.length !== 1 || fixedRecord(on[0]),
      onSelect: () => setEditing(on[0]),
    },
    {
      icon: Trash2,
      label: t('memory.records.remove'),
      disabled: removed.isPending || on.some(fixedRecord),
      onSelect: () => setRemoving(on),
    },
  ];
  return (
    <>
      {removed.isError && <p className="text-sm text-danger">{errorMessage(removed.error, t)}</p>}
      <ChoiceList
        items={records}
        idOf={(record) => record.id}
        choice={choice}
        label={t('memory.records')}
        rowClass="border-b border-line py-2 last:border-b-0"
        boxClass="mt-0.5 mr-2 self-start"
        actions={actionsOf}
        onRemove={(chosen) => {
          if (!chosen.some(fixedRecord)) setRemoving(chosen);
        }}
      >
        {(record, { opener }) => (
          <RecordRow
            record={record}
            opener={opener}
            onEdit={() => setEditing(record)}
            onRemove={() => setRemoving([record])}
          />
        )}
      </ChoiceList>
      {editing && <RecordDialog scope={scope} record={editing} onClose={() => setEditing(null)} />}
      {removing && (
        <ConfirmDialog
          heading={t('memory.records.removeHeading')}
          confirmLabel={t('memory.records.remove')}
          onConfirm={() => removed.mutate(removing)}
          onClose={() => setRemoving(null)}
        >
          {removing.length === 1
            ? removing[0].name
            : `${t('explorer.selected')}: ${formatNumber(removing.length)}`}
        </ConfirmDialog>
      )}
    </>
  );
}

function Publishing({ scope, on }: { scope: string; on: boolean }) {
  const { t } = useI18n();
  const refresh = useRefresh();
  const switched = useMutation({
    mutationFn: (next: boolean) => postJson('/api/memory/publish', { scope, on: next }),
    onSettled: refresh,
  });
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={switched.isPending ? Boolean(switched.variables) : on}
        disabled={switched.isPending}
        onChange={(event) => switched.mutate(event.target.checked)}
      />
      {t('memory.records.published')}
      {switched.isError && <span className="text-danger">{errorMessage(switched.error, t)}</span>}
    </label>
  );
}

/** The records of the agent's memory in the database (MB-U), each entered one way: the owner's
    written at once, an agent's rule waiting as a proposal above. */
export function Records({ names }: { names: ReadonlyMap<string, string> }) {
  const { t, formatNumber } = useI18n();
  const [scope, setScope] = useState('general');
  const [adding, setAdding] = useState(false);
  const scopes = useQuery({
    queryKey: ['memory', 'scopes'],
    queryFn: () => getJson<{ scopes: Scope[] }>('/api/memory/scopes'),
    retry: false,
  });
  const titled = (each: Scope) =>
    each.kind === 'general'
      ? t('workspace.general')
      : (names.get(each.folder) ?? (each.title || each.key));
  return (
    <Headed
      heading={t('memory.records')}
      action={
        <button type="button" onClick={() => setAdding(true)} className={button}>
          {t('memory.records.new')}
        </button>
      }
    >
      {scopes.isError && <p className="text-sm text-danger">{errorMessage(scopes.error, t)}</p>}
      {scopes.data && (
        <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
          <div className="w-full max-w-sm">
            <Picker
              label={t('memory.records.scope')}
              value={scope}
              options={scopes.data.scopes.map(
                (each) => [each.key, `${titled(each)} (${formatNumber(each.records)})`] as const,
              )}
              onChange={setScope}
            />
          </div>
          <Publishing
            key={scope}
            scope={scope}
            on={scopes.data.scopes.find((each) => each.key === scope)?.published ?? false}
          />
        </div>
      )}
      <Listed scope={scope} />
      {adding && <RecordDialog scope={scope} onClose={() => setAdding(false)} />}
    </Headed>
  );
}
