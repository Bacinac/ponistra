import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { getJson, postJson } from './api';
import { useI18n } from './i18n';
import { nodeHref, TREE, type Role, type TreeNode } from './tree';

export interface Note extends TreeNode {
  role: Role;
  /** The text after the note's first line, as much as its card shows. */
  excerpt: string;
}

const NOTES = [...TREE, 'notes'];

export function useNotes() {
  return useQuery({
    queryKey: NOTES,
    queryFn: () => getJson<{ folder: string | null; notes: Note[] }>('/api/notes'),
  });
}

/** A new note in the user's notes, with the text and link given, opened as it is made. */
export function useNewNote() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const queryClient = useQueryClient();
  // A page that only makes the note gives way to it, so going back does not make another.
  const asked = new URLSearchParams(search);
  const replace = pathname === '/share' || asked.has('new') || asked.has('voice');
  return useMutation({
    mutationFn: (given: { text?: string; link?: string } = {}) =>
      postJson<TreeNode>('/api/notes', {
        title: t('notes.untitled'),
        ...given,
      }),
    onSuccess: (note) => {
      void queryClient.invalidateQueries({ queryKey: TREE });
      void navigate(nodeHref(note), { replace });
    },
  });
}

function wantsNote(event: KeyboardEvent): boolean {
  return (
    !event.defaultPrevented &&
    event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    event.code === 'KeyN'
  );
}

/** Alt+N makes a new note from any page. */
export function useNoteShortcut() {
  const { mutate } = useNewNote();
  useEffect(() => {
    function make(event: KeyboardEvent) {
      if (!wantsNote(event)) return;
      event.preventDefault();
      mutate({});
    }
    window.addEventListener('keydown', make);
    return () => window.removeEventListener('keydown', make);
  }, [mutate]);
}
