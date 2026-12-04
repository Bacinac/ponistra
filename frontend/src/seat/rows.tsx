import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, LoaderCircle, type LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { button, field } from '../styles';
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
  state?: string;
  marks?: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <li className="rounded border border-line bg-raised">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={onToggle}
        className="flex w-full min-w-0 items-center gap-3 rounded px-3 py-2.5 text-left hover:bg-hover"
      >
        <Icon size={18} aria-hidden className="shrink-0" />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        {marks}
        {state && <span className="shrink-0 text-sm text-muted">{state}</span>}
        <Chevron size={16} aria-hidden className="shrink-0 text-muted" />
      </button>
      {open && (
        <div id={id} className="flex flex-col gap-3 border-t border-line px-3 py-3">
          {children}
        </div>
      )}
    </li>
  );
}

export interface Action {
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

/** A button of an entry's action, turning into its progress while the agent works on it. */
export function ActionButton({
  label,
  busy,
  disabled,
  onClick,
  look = button,
  type = 'button',
}: {
  label: string;
  busy?: string | false;
  disabled?: boolean;
  onClick?: () => void;
  look?: string;
  type?: 'button' | 'submit';
}) {
  return (
    <button type={type} className={look} disabled={disabled} onClick={onClick}>
      {busy && <LoaderCircle size={16} aria-hidden className="animate-spin" />}
      {busy || label}
    </button>
  );
}

export function Problem({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="text-sm text-danger">
      {message}
    </p>
  ) : null;
}

/** One page of the machine's settings, under its own address. */
export function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-8">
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

/** A choice that is saved the moment it is made. */
export function Choice<T extends string | number>({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  disabled?: boolean;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1 text-sm">
      <label htmlFor={id} className="text-muted">
        {label}
      </label>
      <select
        id={id}
        value={String(value)}
        disabled={disabled}
        onChange={(event) => {
          const chosen = options.find(([option]) => String(option) === event.target.value);
          if (chosen) onChange(chosen[0]);
        }}
        className={field}
      >
        {options.map(([option, text]) => (
          <option key={String(option)} value={String(option)}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Check({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}

/** What a setting's request answered in place of its data. */
export function Unread({ error }: { error: Error | null }) {
  const { t } = useI18n();
  if (!error) return <p className="text-sm text-muted">{t('seat.loading')}</p>;
  return <Problem message={failure(error, t, { 409: 'seat.error.noSession' })} />;
}
