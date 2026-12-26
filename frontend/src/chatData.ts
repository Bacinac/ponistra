import { useQuery } from '@tanstack/react-query';
import { getJson } from './api';
import type { MessageKey } from './i18n/hr';
import { useLive, type Summary } from './live';

export const LAST = 'ponistra.conversation';

export interface Shown {
  id: string;
  kind: Summary['kind'];
  title: string;
  private: boolean;
  people: string[];
  joined: boolean;
  removable: boolean;
  meeting: string | null;
}

/** Where a conversation is read and written, and how far it has moved: as one of its members,
    or as a guest in a call of its meeting (S2-2). */
export interface Talk {
  /** The messages are under `${at}/messages`, the reading under `${at}/read`. */
  at: string;
  changed: string | undefined;
  unread: number;
  /** Where those the user may name are found; a guest names nobody. */
  people?: string;
  /** An open channel read by someone not in it, which the live state does not carry. */
  peek?: boolean;
}

/** The conversation the user was last in on this browser, which a wide screen opens again. */
export function lastConversation(): string | null {
  try {
    return localStorage.getItem(LAST);
  } catch {
    return null;
  }
}

export function useSummary(id: string): Summary | undefined {
  return useLive().conversations.find((each) => each.id === id);
}

export function useMemberTalk(id: string): Talk {
  const summary = useSummary(id);
  return {
    at: `/api/conversations/${id}`,
    people: `/api/conversations/${id}/people`,
    changed: summary?.changed,
    unread: summary?.unread ?? 0,
  };
}

export function useShown(id: string, enabled = true) {
  return useQuery({
    queryKey: ['conversations', id],
    queryFn: () => getJson<Shown | null>(`/api/conversations/${id}`),
    enabled,
  });
}

export function nameOf(summary: Summary, t: (key: MessageKey) => string): string {
  return summary.title || summary.people.join(', ') || t('meeting.untitled');
}
