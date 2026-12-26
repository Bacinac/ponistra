import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import * as Y from 'yjs';
import { threadsKey } from '../commentsData';
import { watchNews } from '../editor/news';
import { joinRoom, useRecheck } from '../room';
import { fieldsIn, type Filled } from './form';
import { marksOf, OWN, redactionsOf, type Mark, type Redaction } from './notes';

/** The file's own room: its highlights and strokes, its form's values, what is marked to be
 * blacked out of a copy, and what this reader takes back of theirs. */
export interface FileRoom {
  write: (change: (marks: Y.Map<Mark>) => void) => void;
  redact: (change: (redactions: Y.Map<Redaction>) => void) => void;
  fields: Y.Map<Filled>;
  fill: (change: (fields: Y.Map<Filled>) => void, origin: string) => void;
  undo: Y.UndoManager;
  subscribe: (changed: () => void) => () => void;
  current: () => readonly [string, Mark][];
  redactions: () => readonly [string, Redaction][];
}

/** Joins the file's room once it has synced, none for a file without one; the room also tells
 * when its comments change. */
export function useFileRoom(room: string | null, fileId: string): FileRoom | null {
  const recheck = useRecheck(fileId);
  const queryClient = useQueryClient();
  const [joined, setJoined] = useState<FileRoom | null>(null);
  useEffect(() => {
    if (!room) return;
    const doc = new Y.Doc();
    const marks = marksOf(doc);
    const fields = fieldsIn(doc);
    const redactions = redactionsOf(doc);
    // A field's typing and what the form's scripts reckon of it make one step, which the form
    // ends when another field is entered; a note is a step of its own.
    const undo = new Y.UndoManager([marks, fields, redactions], {
      trackedOrigins: new Set([OWN]),
      captureTimeout: Infinity,
    });
    const listeners = new Set<() => void>();
    let snapshot: readonly [string, Mark][] = [];
    let marked: readonly [string, Redaction][] = [];
    const tell = () => {
      for (const listener of listeners) listener();
    };
    marks.observe(() => {
      snapshot = [...marks.entries()];
      tell();
    });
    redactions.observe(() => {
      marked = [...redactions.entries()];
      tell();
    });
    const step = (change: () => void) => {
      undo.stopCapturing();
      doc.transact(change, OWN);
      undo.stopCapturing();
    };
    const { provider, leave } = joinRoom(room, doc, recheck);
    let ready = false;
    provider.on('sync', (synced: boolean) => {
      if (!synced || ready) return;
      ready = true;
      snapshot = [...marks.entries()];
      marked = [...redactions.entries()];
      setJoined({
        write: (change) => step(() => change(marks)),
        redact: (change) => step(() => change(redactions)),
        fields,
        fill: (change, origin) => doc.transact(() => change(fields), origin),
        undo,
        subscribe: (changed) => {
          listeners.add(changed);
          return () => listeners.delete(changed);
        },
        current: () => snapshot,
        redactions: () => marked,
      });
    });
    watchNews(provider, 'comments', () =>
      queryClient.invalidateQueries({ queryKey: threadsKey(fileId) }),
    );
    return () => {
      leave();
      undo.destroy();
      doc.destroy();
      setJoined(null);
    };
  }, [room, fileId, recheck, queryClient]);
  return joined;
}
