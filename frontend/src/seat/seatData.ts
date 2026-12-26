import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import type { Cause, PersonState, SeatNetwork } from '../machines/contract';
import { act, EVERY, read } from './api';
import { failure } from './failure';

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

const NETWORK = ['seat', 'network'] as const;

export function useStatus() {
  return useQuery({
    queryKey: NETWORK,
    queryFn: () => read<SeatNetwork>('network'),
    refetchInterval: EVERY,
    retry: false,
  });
}

export const CAUSES: Record<Cause, [MessageKey, MessageKey?]> = {
  ok: ['seat.cause.ok'],
  'not-configured': ['seat.cause.notConfigured', 'seat.cause.notConfigured.text'],
  'no-link': ['seat.cause.noLink', 'seat.cause.noLink.text'],
  'no-address': ['seat.cause.noAddress', 'seat.cause.noAddress.text'],
  'no-dns': ['seat.cause.noDns', 'seat.cause.noDns.text'],
  portal: ['seat.cause.portal', 'seat.cause.portal.text'],
  unreachable: ['seat.cause.unreachable', 'seat.cause.unreachable.text'],
};

export function networkHeading(cause: Cause): MessageKey {
  return CAUSES[cause]?.[0] ?? 'seat.cause.unknown';
}

export const papers = ['bacina', 'coast'] as const;
export type Paper = (typeof papers)[number];
type Appearance = Record<'sign_in' | 'desktop', Paper>;

export const useAppearance = () => useSetting<Appearance>('appearance', false);

export const usePerson = () => useSetting<PersonState>('person');
