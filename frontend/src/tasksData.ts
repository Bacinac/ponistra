import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query';
import { CheckCheck, Trash2, Undo2 } from 'lucide-react';
import { deleteJson, getJson, patchJson } from './api';
import { type RowAction } from './choice';
import { type Occurrence } from './calendarData';
import { useI18n } from './i18n';

type Chosen = Pick<Task, 'id' | 'done'>;

export function useTaskChange<V>(mutationFn: (variables: V) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: TASKS }),
  });
}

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
