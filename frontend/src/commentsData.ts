import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useState } from 'react';
import { getJson } from './api';
import { type User } from './auth';
import { type Anchor, type CellAnchor, type InText } from './anchors';

export interface ThreadComment {
  id: string;
  author: User | null;
  outside_author: string;
  body: string;
  created_at: string;
  edited_at: string | null;
}

/** Left, bottom, right and top in the page's own coordinates, as the file draws it. */
export type PageRect = [number, number, number, number];

/** The text chosen on a file's page, or a point there. */
export type PageAnchor =
  { page: number; rects: PageRect[] } | { page: number; at: [number, number] };

export interface Thread {
  id: string;
  tab: string | null;
  anchor: Anchor | CellAnchor | PageAnchor;
  quote: string;
  created_at: string;
  resolved_at: string | null;
  resolved_by: User | null;
  comments: ThreadComment[];
}

/** A thread being written, on the text selected when it was started. */
export interface Draft {
  tab: string | null;
  anchor: Anchor | CellAnchor | PageAnchor;
  quote: string;
}

export function threadsKey(document: string) {
  return ['threads', document] as const;
}

export function useThreads(document: string) {
  return useQuery({
    queryKey: threadsKey(document),
    queryFn: () => getJson<{ threads: Thread[] }>(`/api/nodes/${document}/threads`),
    select: (data) => data.threads,
  });
}

/** What a document's page and its editor share about comments. */
export interface Desk {
  /** The thread the text and the panel point at, from the address. */
  active: string | null;
  /** Counts each time a thread is asked to be shown, so asking again shows it again. */
  shown: number;
  draft: Draft | null;
  /** Known once the tab's text is in. */
  inText: InText | null;
  start: (draft: Draft) => void;
  show: (thread: string | null) => void;
  drop: () => void;
  place: (inText: InText | null) => void;
}

export const DeskContext = createContext<Desk | null>(null);

export function useDesk(): Desk | null {
  return useContext(DeskContext);
}

export function useDeskState(
  active: string | null,
  open: (thread: string | null, replace: boolean) => void,
): Desk {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [inText, setInText] = useState<InText | null>(null);
  const [shown, setShown] = useState(0);
  return {
    active,
    shown,
    draft,
    inText,
    start: (next) => {
      setDraft(next);
      open(null, false);
    },
    show: (thread) => {
      setShown((count) => count + 1);
      open(thread, true);
    },
    drop: () => setDraft(null),
    place: setInText,
  };
}
