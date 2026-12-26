import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  FolderInput,
  KeyRound,
  ListChecks,
  RefreshCw,
  Server,
  Unplug,
  type LucideIcon,
} from 'lucide-react';
import { deleteJson, patchJson, postJson } from './api';
import type { MessageKey } from './i18n/hr';

export type Why = 'narrower' | 'unreadable' | 'too_long' | 'link' | 'too_large';
export type Kept =
  'too_many_cells' | 'too_many_formulas' | 'too_large' | 'newer_file' | 'unreadable';

/** A company folder's connection to a folder on a file server of the organisation (D37). */
export interface FileServer {
  address: string;
  mode: 'copy' | 'inbox';
  username: string;
  state: 'reading' | 'read' | 'copying' | 'ready';
  error: string;
  found: {
    files?: number;
    folders?: number;
    bytes?: number;
    free?: number;
    copied?: number;
    taken?: number;
    left?: { path: string; why: Why }[];
    left_count?: number;
    kept?: { path: string; kept: Kept }[];
  };
  moving: boolean;
  read_at: string | null;
}

export interface Connectable {
  id: string;
  name: string;
  empty: boolean;
  share?: FileServer | null;
}

export type FileServerAction =
  'connect' | 'inventory' | 'refresh' | 'move' | 'signIn' | 'disconnect';

export const FILE_SERVER_LOOKS: Record<FileServerAction, { icon: LucideIcon; label: MessageKey }> =
  {
    connect: { icon: Server, label: 'fileServer.connect' },
    inventory: { icon: ListChecks, label: 'fileServer.inventory' },
    refresh: { icon: RefreshCw, label: 'fileServer.refresh' },
    move: { icon: FolderInput, label: 'fileServer.move' },
    signIn: { icon: KeyRound, label: 'fileServer.signIn' },
    disconnect: { icon: Unplug, label: 'fileServer.disconnect' },
  };

export const path = (place: Connectable) => `/api/company/${place.id}/share`;

export function fileServerActions(share: FileServer | null | undefined): FileServerAction[] {
  if (!share) return ['connect'];
  if (share.mode === 'inbox') return ['refresh', 'signIn', 'disconnect'];
  const movable = (share.state === 'copying' || share.state === 'ready') && !share.moving;
  return [
    ...(share.state === 'reading' ? [] : ['inventory' as const]),
    'refresh',
    ...(movable ? ['move' as const] : []),
    'signIn',
    'disconnect',
  ];
}

export function useTouched(touches: string[][]) {
  const queryClient = useQueryClient();
  return () => Promise.all(touches.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
}

/** What is done at once, its failure shown where the section shows its own. */
export function useFileServerChange(touches: string[][]) {
  const touched = useTouched(touches);
  return useMutation({
    mutationFn: ({ place, action }: { place: Connectable; action: FileServerAction }) => {
      if (action === 'move') return postJson(`${path(place)}/move`);
      if (action === 'disconnect') return deleteJson(path(place));
      return patchJson(path(place), {});
    },
    onSuccess: touched,
  });
}
