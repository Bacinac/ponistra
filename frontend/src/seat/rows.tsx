import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LucideIcon } from 'lucide-react';
import { useId, useRef, useState, type ReactNode } from 'react';
import { RowButton, Status } from '../controls';
import type { Said } from '../machines/Line';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { Problem } from '../machines/parts';
import { act, EVERY, read } from './api';
import { failure } from './failure';

/** One entry of a list on the seat screen: what it is at a glance, what can be done with it
 * once opened. */
export function Row({
  icon: Icon,
  name,
  state,
  marks,
  open,
  onToggle,
  children,
}: {
  icon: LucideIcon;
  name: string;
  /** A value as text, a state as its icon. */
  state?: string | Said;
  marks?: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <li className="overflow-hidden rounded-xl border border-line bg-raised">
      <RowButton open={open} aria-controls={id} onClick={onToggle}>
        <span className="ponistra-symbol">
          <Icon size={18} aria-hidden />
        </span>
        <span className="min-w-0 flex-1 truncate">{name}</span>
        {marks}
        {typeof state === 'string' ? (
          <span className="shrink-0 text-sm text-muted">{state}</span>
        ) : (
          state && <Status {...state} />
        )}
      </RowButton>
      {open && (
        <div id={id} className="flex flex-col gap-3 border-t border-line px-3 py-3">
          {children}
        </div>
      )}
    </li>
  );
}

interface Action {
  path: string;
  body: object;
  method?: 'POST' | 'PUT' | 'DELETE';
  /** What a status means for this action, where it says more than the general words. */
  own?: Partial<Record<number, MessageKey>>;
}

/** The agent's actions on one entry: one at a time, the list read again once it has answered. */
export function useAction(list: readonly unknown[], done?: () => void) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const mutation = useMutation<void, Error, Action>({
    mutationFn: ({ path, body, method }) => act(path, body, method),
    onSuccess: done,
    onSettled: () => queryClient.invalidateQueries({ queryKey: list }),
  });
  const error = mutation.error && failure(mutation.error, t, mutation.variables?.own);
  return { ...mutation, message: error || null };
}

/** One page of the machine's settings, under its own address. */
export function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children}
    </div>
  );
}

/** A setting of the machine as the agent reads it again from its home on every request. */
export function useSetting<T>(path: string, every: number | false = EVERY, enabled = true) {
  return useQuery({
    queryKey: ['seat', path],
    queryFn: () => read<T>(path),
    refetchInterval: every,
    retry: false,
    enabled,
  });
}

/** What a setting's request answered in place of its data. */
export function Unread({ error }: { error: Error | null }) {
  const { t } = useI18n();
  if (!error) return <p className="text-sm text-muted">{t('seat.loading')}</p>;
  return <Problem message={failure(error, t, { 409: 'seat.error.noSession' })} />;
}

/** A drag previews locally. Send one value on release and keep it until the device answers. */
export function useSlider(value: number, save: (v: number) => Promise<void>) {
  const [preview, setPreview] = useState<number>();
  const dragging = useRef(false);
  const draft = useRef<number | undefined>(undefined);
  const saving = useRef(false);
  const queued = useRef<number | undefined>(undefined);
  const send = (next: number) => {
    saving.current = true;
    const done = () => {
      const pending = queued.current;
      queued.current = undefined;
      if (pending !== undefined) {
        send(pending);
        return;
      }
      saving.current = false;
      if (draft.current === undefined) setPreview(undefined);
    };
    // useAction exposes the error next to the controls.
    void save(next).then(done, done);
  };
  const commit = () => {
    dragging.current = false;
    const next = draft.current;
    draft.current = undefined;
    if (next === undefined) return;
    if (saving.current) queued.current = next;
    else if (value !== next) send(next);
    else setPreview(undefined);
  };
  return {
    value: preview ?? value,
    onPointerDown: () => {
      dragging.current = true;
    },
    onPointerUp: commit,
    onLostPointerCapture: commit,
    onPointerCancel: () => {
      dragging.current = false;
      draft.current = undefined;
      setPreview(undefined);
    },
    onBlur: commit,
    onChange: (v: number) => {
      draft.current = v;
      setPreview(v);
      if (!dragging.current) commit();
    },
  };
}
