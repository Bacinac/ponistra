import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  CalendarDays,
  CheckCheck,
  CircleAlert,
  ListChecks,
  ChevronRight,
  ListTodo,
  Plus,
  Trash2,
  Undo2,
} from 'lucide-react';
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { deleteJson, getJson, patchJson, postJson } from './api';
import { MiniMonth } from './calendar';
import { ChoiceList, useChoice, type ChoiceRow, type RowAction } from './choice';
import { dayOf, type Occurrence } from './calendarData';
import { Cancel, Modal } from './dialogs';
import { Frame, Loaded, Loading, PrimaryAction } from './frame';
import { useI18n } from './i18n';
import { dangerButton, field, primaryButton } from './styles';
import { errorMessage } from './tree';
import { IconButton } from './controls';

export const TASKS = ['tasks'] as const;

export interface TaskSource {
  kind: 'mail' | 'event' | 'document' | 'message';
  label: string;
  link: string;
}

export interface Task {
  id: number;
  text: string;
  due: string | null;
  done: boolean;
  done_at: string | null;
  source: TaskSource | null;
  changed_at: string;
}

/** What a task is made from: the line it starts as, its day where one is at hand, and where it
 * leads back to. */
export interface Draft {
  text: string;
  due?: string;
  source?: TaskSource;
}

export function useTasks() {
  return useQuery({
    queryKey: TASKS,
    queryFn: () => getJson<{ tasks: Task[] }>('/api/tasks'),
  });
}

function useTaskChange<V>(mutationFn: (variables: V) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: TASKS }),
  });
}

/** A task on its day among the events, drawn by the views like one and opened as itself. */
export function taskShown(task: Task): Occurrence {
  return {
    event: -task.id,
    master: -task.id,
    calendar: -1,
    recurrence_id: null,
    summary: task.text,
    location: '',
    conference: '',
    all_day: true,
    start: task.due!,
    end: task.due!,
    status: task.done ? 'cancelled' : 'confirmed',
    busy: false,
    private: false,
    recurring: false,
    moved: false,
    response: '',
    attendees: 0,
    task: task.id,
  };
}

export function TaskDialog({
  task,
  draft,
  onClose,
}: {
  task?: Task;
  draft?: Draft;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [form, setForm] = useState({
    text: task?.text ?? draft?.text ?? '',
    due: task?.due ?? draft?.due ?? '',
    done: task?.done ?? false,
  });
  const source = task ? task.source : (draft?.source ?? null);
  const unchanged =
    !form.text.trim() ||
    (task !== undefined &&
      form.text.trim() === task.text &&
      form.due === (task.due ?? '') &&
      form.done === task.done);
  const save = useTaskChange(() => {
    const body = { text: form.text.trim(), due: form.due || null, done: form.done };
    return task
      ? patchJson(`/api/tasks/${task.id}`, body)
      : postJson('/api/tasks', { ...body, source });
  });
  const remove = useTaskChange(() => deleteJson(`/api/tasks/${task!.id}`));
  const set = (changes: Partial<typeof form>) => setForm({ ...form, ...changes });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form.text.trim()) return;
    save.mutate(undefined, { onSuccess: onClose });
  }

  const error = save.error ?? remove.error;
  return (
    <Modal heading={t(task ? 'tasks.edit' : 'tasks.new')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm">
          {t('tasks.text')}
          <input
            type="text"
            required
            autoFocus
            maxLength={1000}
            value={form.text}
            onChange={(event) => set({ text: event.target.value })}
            className={field}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t('tasks.due')}
          <input
            type="date"
            value={form.due}
            onChange={(event) => set({ due: event.target.value })}
            className={field}
          />
        </label>
        {task && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.done}
              onChange={(event) => set({ done: event.target.checked })}
            />
            {t('tasks.done')}
          </label>
        )}
        {source && (
          <p className="text-sm text-muted">
            {t(`tasks.from.${source.kind}`)}:{' '}
            <Link to={source.link} className="text-link hover:underline" onClick={onClose}>
              {source.label || source.link}
            </Link>
          </p>
        )}
        {error && <p className="text-sm text-danger">{errorMessage(error, t)}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {task && (
            <button
              type="button"
              onClick={() => remove.mutate(undefined, { onSuccess: onClose })}
              disabled={remove.isPending}
              className={`${dangerButton} mr-auto`}
            >
              <Trash2 size={16} aria-hidden />
              {t('tasks.delete')}
            </button>
          )}
          <Cancel />
          <button type="submit" disabled={save.isPending || unchanged} className={primaryButton}>
            {t(task ? 'tree.save' : 'tree.create')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function TaskRow({
  task,
  opener,
  onOpen,
}: {
  task: Task;
  opener: ChoiceRow['opener'];
  onOpen: (task: Task) => void;
}) {
  const { t, formatDate } = useI18n();
  const toggle = useTaskChange((done: boolean) => patchJson(`/api/tasks/${task.id}`, { done }));
  // Ticked at once, as a box is; the list regroups when the server has it.
  const [done, setDone] = useState(task.done);
  useEffect(() => setDone(task.done), [task.done]);
  const overdue = !task.done && task.due !== null && task.due < dayOf(new Date());
  return (
    <>
      <input
        type="checkbox"
        checked={done}
        onChange={(event) => {
          setDone(event.target.checked);
          toggle.mutate(event.target.checked);
        }}
        aria-label={`${t('tasks.done')}: ${task.text}`}
        className="size-4 shrink-0"
      />
      <button
        type="button"
        {...opener}
        onClick={(event) => {
          opener.onClick(event);
          if (!event.defaultPrevented) onOpen(task);
        }}
        className="flex min-w-0 flex-1 flex-col text-left hover:underline"
      >
        <span className={`truncate text-sm ${task.done ? 'text-muted line-through' : ''}`}>
          {task.text}
        </span>
        {(task.due || task.source) && (
          <span className="flex items-center gap-1 truncate text-xs text-muted">
            {task.due && (
              <span className={`inline-flex items-center gap-1 ${overdue ? 'text-danger' : ''}`}>
                <CalendarDays size={12} aria-hidden />
                {formatDate(task.due)}
              </span>
            )}
            {task.due && task.source && <span>·</span>}
            {task.source && <span className="truncate">{task.source.label}</span>}
          </span>
        )}
      </button>
    </>
  );
}

/** Ticking, unticking and deleting tasks, in any list that shows them. */
export function useTaskActions() {
  const { t } = useI18n();
  const tick = useTaskChange(({ on, done }: { on: Chosen[]; done: boolean }) =>
    Promise.all(on.map((task) => patchJson(`/api/tasks/${task.id}`, { done }))),
  );
  const removal = useTaskChange((on: Chosen[]) =>
    Promise.all(on.map((task) => deleteJson(`/api/tasks/${task.id}`))),
  );
  const remove = (on: Chosen[], done: () => void) => removal.mutate(on, { onSuccess: done });
  const actionsOf = (on: Chosen[], done: () => void): RowAction[] => [
    {
      icon: CheckCheck,
      label: t('tasks.markDone'),
      disabled: tick.isPending || on.every((task) => task.done),
      onSelect: () => tick.mutate({ on, done: true }, { onSuccess: done }),
    },
    {
      icon: Undo2,
      label: t('tasks.markUndone'),
      disabled: tick.isPending || !on.some((task) => task.done),
      onSelect: () => tick.mutate({ on, done: false }, { onSuccess: done }),
    },
    {
      icon: Trash2,
      label: t('tasks.delete'),
      disabled: removal.isPending,
      onSelect: () => remove(on, done),
    },
  ];
  return { actionsOf, remove, failure: tick.error ?? removal.error };
}

type Chosen = Pick<Task, 'id' | 'done'>;

/** The tasks as a list chosen from, ticked, unticked or deleted together. */
function TaskList({
  tasks,
  label,
  groupOf,
  groupLabel,
  heading,
  onOpen,
}: {
  tasks: Task[];
  label: string;
  groupOf?: (task: Task) => string;
  groupLabel?: (group: string) => string;
  heading?: (group: string) => ReactNode;
  onOpen: (task: Task) => void;
}) {
  const { t } = useI18n();
  const choice = useChoice(tasks.map((task) => task.id));
  const { actionsOf, remove, failure } = useTaskActions();
  const done = () => choice.choose([]);
  return (
    <>
      {failure && <p className="px-2 text-sm text-danger">{errorMessage(failure, t)}</p>}
      <ChoiceList
        items={tasks}
        idOf={(task) => task.id}
        choice={choice}
        label={label}
        rowClass="gap-3 rounded-xl px-2 py-2"
        groupProps={groupOf ? () => ({ className: 'ponistra-card p-3 sm:p-4' }) : undefined}
        boxClass=""
        groupOf={groupOf}
        groupLabel={groupLabel}
        heading={heading}
        actions={(on) => actionsOf(on, done)}
        onRemove={(chosen) => remove(chosen, done)}
      >
        {(task, row) => <TaskRow task={task} opener={row.opener} onOpen={onOpen} />}
      </ChoiceList>
    </>
  );
}

type Group = 'overdue' | 'today' | 'later' | 'undated' | 'done';

function groupOf(task: Task, today: string): Group {
  if (task.done) return 'done';
  if (task.due === null) return 'undated';
  if (task.due < today) return 'overdue';
  return task.due === today ? 'today' : 'later';
}

const GROUPS: Group[] = ['overdue', 'today', 'later', 'undated', 'done'];

const GROUP_ICONS = {
  overdue: CircleAlert,
  today: CalendarDays,
  later: CalendarClock,
  undated: ListTodo,
  done: CheckCheck,
};

function List({ tasks }: { tasks: Task[] }) {
  const { t, formatNumber } = useI18n();
  const [dialog, setDialog] = useState<{ task?: Task } | null>(null);
  const [query, setQuery] = useSearchParams();
  const wanted = Number(query.get('task'));
  useEffect(() => {
    if (!wanted) return;
    const task = tasks.find((each) => each.id === wanted);
    if (task) setDialog({ task });
    const rest = new URLSearchParams(query);
    rest.delete('task');
    setQuery(rest, { replace: true });
  }, [wanted, tasks, query, setQuery]);
  const today = dayOf(new Date());
  const grouped = new Map<Group, Task[]>(GROUPS.map((each) => [each, []]));
  for (const task of tasks) grouped.get(groupOf(task, today))!.push(task);
  return (
    <Frame
      title={t('tasks.title')}
      folders={false}
      side={<MiniMonth day={today} view="day" />}
      primary={<PrimaryAction icon={Plus} label={t('tasks.new')} onClick={() => setDialog({})} />}
    >
      <div className="flex w-full max-w-3xl flex-col gap-6">
        {tasks.length === 0 && (
          <p className="ponistra-card flex items-center gap-3 p-5 text-sm text-muted">
            <span className="ponistra-symbol">
              <ListTodo size={19} aria-hidden />
            </span>
            {t('tasks.none')}
          </p>
        )}
        {tasks.length > 0 && (
          <TaskList
            tasks={GROUPS.flatMap((group) => grouped.get(group)!)}
            label={t('tasks.title')}
            groupOf={(task) => groupOf(task, today)}
            groupLabel={(group) => t(`tasks.group.${group as Group}`)}
            heading={(group) => {
              const key = group as Group;
              const Icon = GROUP_ICONS[key];
              return (
                <h2 className="ponistra-section flex items-center gap-3 border-b border-line pb-3">
                  <span className="ponistra-symbol">
                    <Icon
                      size={19}
                      aria-hidden
                      className={key === 'overdue' ? 'text-danger' : ''}
                    />
                  </span>
                  {t(`tasks.group.${key}`)}
                  <span
                    aria-hidden
                    className="ml-auto rounded-full bg-selected px-2.5 py-0.5 text-xs tabular-nums"
                  >
                    {formatNumber(grouped.get(key)!.length)}
                  </span>
                </h2>
              );
            }}
            onOpen={(task) => setDialog({ task })}
          />
        )}
      </div>
      {dialog && <TaskDialog task={dialog.task} onClose={() => setDialog(null)} />}
    </Frame>
  );
}

export function TasksPage() {
  const tasks = useTasks();
  return <Loaded query={tasks}>{(data) => <List tasks={data.tasks} />}</Loaded>;
}

/** The tasks due, on Today: what is for today and what was for before. */
export function TasksTile() {
  const { t } = useI18n();
  const tasks = useTasks();
  const heading = useId();
  const [dialog, setDialog] = useState<{ task?: Task } | null>(null);
  const today = dayOf(new Date());
  const due = (tasks.data?.tasks ?? []).filter(
    (each) => !each.done && each.due !== null && each.due <= today,
  );
  return (
    <section aria-labelledby={heading} className="ponistra-card flex flex-col gap-2 p-4">
      <div className="flex items-center gap-2 px-2">
        <span className="ponistra-symbol">
          <ListChecks size={19} aria-hidden />
        </span>
        <h2 id={heading} className="ponistra-section">
          {t('tasks.due.title')}
        </h2>
        <IconButton label={t('tasks.new')} onClick={() => setDialog({})}>
          <Plus size={16} aria-hidden />
        </IconButton>
        <Link
          to="/tasks"
          className="ml-auto flex items-center gap-0.5 rounded text-sm text-link hover:underline"
        >
          {t('tasks.title')}
          <ChevronRight size={16} aria-hidden />
        </Link>
      </div>
      {tasks.isPending ? (
        <Loading />
      ) : tasks.isError ? (
        <p className="px-2 text-sm text-danger">{errorMessage(tasks.error, t)}</p>
      ) : due.length === 0 ? (
        <p className="flex items-center gap-2 px-2 text-sm text-muted">
          <ListTodo size={14} aria-hidden />
          {t('tasks.due.none')}
        </p>
      ) : (
        <TaskList tasks={due} label={t('tasks.due.title')} onOpen={(task) => setDialog({ task })} />
      )}
      {dialog && (
        <TaskDialog
          task={dialog.task}
          draft={dialog.task ? undefined : { due: today, text: '' }}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  );
}
