import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { getJson, postJson } from './api';
import { useVisitor } from './auth';
import type { FileSource } from './files';

/** What a name the target already holds becomes, one answer for the whole transfer. */
export type Conflict = 'skip' | 'replace' | 'keep';

interface Progress {
  files: number;
  bytes: number;
  of_files: number;
  of_bytes: number;
  skipped: number;
  at: string;
  running: boolean;
}

export interface Transfer {
  id: string;
  state: 'waiting' | 'running' | 'done' | 'failed' | 'cancelled';
  error: string | null;
  answer: Progress | Record<string, never> | null;
  cancellable: boolean;
  from: string;
  from_name: string;
  to: string;
  to_name: string;
  path: string;
  paths: number;
  move: boolean;
}

const TRANSFERS = ['transfers'];
const CHECK_EVERY = 1000;
export const UNDER_WAY = new Set<Transfer['state']>(['waiting', 'running']);
const listeners = new Set<() => void>();
/** The transfers this window started, shown and followed even where they end before a check. */
export const begun = new Set<string>();

const within = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);
const above = (path: string) => path.replace(/\/?[^/]*$/, '');
const last = (path: string) => path.split('/').pop() ?? path;
const tree = (source: FileSource) => source.key.startsWith('ponistra:');
/** A name as Ponistra's tree holds it: a file's title, without its extension. */
const titled = (name: string) => name.replace(/(?<=.)\.[^.]{1,10}$/, '').toLocaleLowerCase('hr');

/** Copies or moves the entries into the folder of the other source, or of the same one, as a
 * job of the backend; a move within one source is a rename of that source instead. */
export async function startTransfer({
  from,
  paths,
  to,
  path,
  move,
  conflict,
}: {
  from: FileSource;
  paths: string[];
  to: FileSource;
  path: string;
  move: boolean;
  conflict: Conflict | null;
}): Promise<unknown> {
  const started = await postJson<Transfer>('/api/jobs', {
    kind: 'transfer',
    from: from.key,
    paths,
    to: to.key,
    path,
    move,
    conflict,
  });
  begun.add(started.id);
  for (const listener of listeners) listener();
  return started;
}

/** The names of the entries chosen that the target folder already holds, which the page asks
 * about once before the transfer starts. */
export async function conflictsOf(
  from: FileSource,
  paths: string[],
  to: FileSource,
  path: string,
): Promise<string[]> {
  const folders = [...new Set(paths.map(above))];
  const listed = await Promise.all(folders.map((folder) => from.list(folder)));
  const shown = new Map<string, string>();
  listed.forEach(({ entries }, at) => {
    for (const entry of entries)
      shown.set(within(folders[at], entry.name), entry.fileName ?? entry.label ?? entry.name);
  });
  const names = paths.map((each) => shown.get(each) ?? last(each));
  const held = (await to.list(path)).entries.map(
    (entry) => entry.fileName ?? entry.label ?? entry.name,
  );
  if (tree(to)) {
    const titles = new Set(held.map((each) => each.toLocaleLowerCase('hr')));
    return names.filter((name) => titles.has(titled(name)));
  }
  const taken = new Set(held);
  return names.filter((name) => taken.has(name));
}

export function useTransfers() {
  const client = useQueryClient();
  const visitor = useVisitor();
  useEffect(() => {
    const woken = () => void client.invalidateQueries({ queryKey: TRANSFERS });
    listeners.add(woken);
    return () => void listeners.delete(woken);
  }, [client]);
  return useQuery({
    queryKey: TRANSFERS,
    queryFn: () => getJson<{ transfers: Transfer[] }>('/api/files/transfers'),
    enabled: !visitor,
    refetchInterval: (query) =>
      query.state.data?.transfers.some((each) => UNDER_WAY.has(each.state)) ? CHECK_EVERY : false,
  });
}

/** The folders a transfer that ended changed are listed anew. */
export function useEnded(transfers: Transfer[]) {
  const client = useQueryClient();
  const seen = useRef(new Map<string, Transfer['state']>());
  useEffect(() => {
    for (const each of transfers) {
      const before = seen.current.get(each.id) ?? (begun.has(each.id) ? 'waiting' : undefined);
      seen.current.set(each.id, each.state);
      if (before === undefined || !UNDER_WAY.has(before) || UNDER_WAY.has(each.state)) continue;
      void client.invalidateQueries({ queryKey: ['files', each.to] });
      if (each.move) void client.invalidateQueries({ queryKey: ['files', each.from] });
    }
  }, [transfers, client]);
}
