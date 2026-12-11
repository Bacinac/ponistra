import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, deleteJson, getJson, patchJson, postJson } from '../api';
import { useSession } from '../auth';
import { isMessageKey, useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import type { Severity } from '../computers/data';
import type { Dot } from '../machines/Line';
import { errorMessage } from '../tree';

interface Base {
  id: number;
  name: string;
  paused: boolean;
  state: 'waiting' | 'up' | 'down';
  since: string | null;
  error: string;
  detail: string;
  heard_at: string | null;
}

export interface AddressSettings {
  target: string;
  status: number;
  word: string;
  verified: boolean;
  every: number;
  timeout: number;
  retries: number;
  /** The milliseconds above which an answer is slow, 0 where no time is judged. */
  slow: number;
}

export interface TunnelSettings {
  target: string;
  every: number;
  retries: number;
}

/** `took` is the milliseconds of its last answer, `usual` those of its last ones. */
export type Address = Base &
  AddressSettings & { kind: 'address'; took: number | null; usual: number | null };
export type Tunnel = Base & TunnelSettings & { kind: 'tunnel' };
export type Job = Base & { kind: 'job'; silence: number };

/** What is wrong on a server, by its kind and what it is of. */
export interface ServerFault {
  key: string;
  kind: string;
  name: string;
  severity: Severity;
  detail: string;
  since: string;
}

interface Part {
  name: string;
  ok: boolean;
  state: string;
}

interface Counts {
  total: number;
  running: number;
  failed: number;
}

/** What is taken now, `cpu` in percent of the whole server; null where it is not told. */
interface Taken {
  cpu: number | null;
  memory: number | null;
}

/** The containers of one Docker: root's, whose `user` is empty, or that of a user. */
export type Docker = Counts &
  Taken & {
    user: string;
    containers: (Taken & { name: string; state: string; failed: boolean })[];
  };

/** A server's last report, null for each part it could not read or does not have. */
export interface Report {
  host: string | null;
  system: string | null;
  kernel: string | null;
  uptime: number | null;
  load: number[] | null;
  cores: number | null;
  cpu: number | null;
  memory: number | null;
  memory_total: number | null;
  network: number | null;
  disk: { name: string; share: number; full: boolean } | null;
  disks: { name: string; share: number }[] | null;
  arrays: Part[] | null;
  pools: (Part & { share: number | null })[] | null;
  units: string[] | null;
  restart: boolean | null;
  counts: Counts | null;
  dockers: Docker[];
  history: { cpu: number[]; memory: number[]; network: number[] };
}

export type Server = Base & { kind: 'server'; report: Report | null; faults: ServerFault[] };

export type Watch = Address | Tunnel | Job | Server;

export interface Outage {
  id: number;
  began_at: string;
  ended_at: string | null;
  error: string;
  detail: string;
}

/** One watch opened, with the secret address a job or a server reports to. */
export type Opened<W extends Watch = Watch> = W & { address: string | null; outages: Outage[] };

const KEY = ['watches'];

/** Every watched address, tunnel, job and server; an administrator's alone. */
export function useWatches() {
  const admin = Boolean(useSession().data?.user?.is_admin);
  return useQuery({
    queryKey: KEY,
    queryFn: () => getJson<{ watches: Watch[] }>('/api/watches'),
    enabled: admin,
  });
}

/** The servers without Ponistra OS. */
export function useServers() {
  const watches = useWatches();
  return {
    ...watches,
    data: watches.data?.watches.filter((each): each is Server => each.kind === 'server'),
  };
}

export function useWatch(id: string) {
  return useQuery({
    queryKey: [...KEY, id],
    queryFn: () => getJson<Opened>(`/api/watches/${id}`),
  });
}

function useWatchChange<G, R>(change: (given: G) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

export const useMade = () =>
  useWatchChange((given: object) => postJson<Opened>('/api/watches', given));

export const useChanged = () =>
  useWatchChange(({ id, ...given }: { id: number } & Record<string, unknown>) =>
    patchJson<Opened>(`/api/watches/${id}`, given),
  );

/** Removes watches: the one opened is not asked for once more on the way out. */
export function useRemoved() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: number[]) => Promise.all(ids.map((id) => deleteJson(`/api/watches/${id}`))),
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY, exact: true }),
  });
}

export function watchError(error: Error, t: (key: MessageKey) => string): string {
  if (error instanceof ApiError && error.code) {
    const key = `watches.error.${error.code}`;
    if (isMessageKey(key)) return t(key);
  }
  return errorMessage(error, t);
}

/** What is wrong in words: of an outage, or of a server by one of its faults. */
export function useSaid() {
  const { t } = useI18n();
  return (kind: string, detail: string, name = '') => {
    const key = `watches.wrong.${kind}`;
    const said = isMessageKey(key) ? t(key) : kind;
    return [said, name, detail].filter(Boolean).join(' · ');
  };
}

export function useStateWords() {
  const { t } = useI18n();
  const said = useSaid();
  return (watch: Base) => {
    if (watch.paused) return t('watches.paused');
    if (watch.state === 'down') return said(watch.error, watch.detail);
    return t(`watches.state.${watch.state}`);
  };
}

export const dotOf = (watch: Base): Dot =>
  watch.paused || watch.state === 'waiting' ? 'off' : watch.state === 'up' ? 'on' : 'bad';

/** A length of time in its two largest units, `2 d 3 h`. */
export function lasting(seconds: number): string {
  if (seconds < 60) return `${Math.max(0, Math.round(seconds))} s`;
  const minutes = Math.floor(seconds / 60);
  const parts = [
    [Math.floor(minutes / 1440), 'd'],
    [Math.floor(minutes / 60) % 24, 'h'],
    [minutes % 60, 'min'],
  ] as const;
  const first = parts.findIndex(([count]) => count > 0);
  return parts
    .slice(first, first + 2)
    .filter(([count]) => count > 0)
    .map(([count, unit]) => `${count} ${unit}`)
    .join(' ');
}
