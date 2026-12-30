import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, deleteJson, getJson, patchJson, postJson } from '../api';
import { useSession } from '../auth';
import { isMessageKey, useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import type { Severity } from '../computers/data';
import type { GPUCard } from '../machines/contract';
import type { Said } from '../machines/Line';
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
  gpus?: GPUCard[] | null;
  host: string | null;
  system: string | null;
  kernel: string | null;
  uptime: number | null;
  load: number[] | null;
  cores: number | null;
  cpu: number | null;
  memory: number | null;
  /** In bytes, as `memory_total`; absent from a report read before Ponistra kept it. */
  memory_used?: number | null;
  memory_total: number | null;
  network: number | null;
  /** The fullest disk, `used` and `size` in bytes, null in a report read before they were kept. */
  disk: {
    name: string;
    used: number | null;
    size: number | null;
    share: number;
    full: boolean;
  } | null;
  /** `used` and `size` in bytes, absent from a report read before Ponistra kept them. */
  disks: { name: string; used?: number; size?: number; share: number }[] | null;
  arrays: Part[] | null;
  pools: (Part & { used?: number | null; size?: number | null; share: number | null })[] | null;
  units: string[] | null;
  restart: boolean | null;
  counts: Counts | null;
  dockers: Docker[];
}

/** `listening` says the server's `ponistra-server listen` waits for commands, `outdated` that
 * its script is older than commands and `older` that it is older than the one Ponistra installs;
 * `ignored` are its faults its administrators ignore. `computer` is the computer of a server
 * whose agent reports and takes commands through its link, `listening` then that the link is up. */
export type Server = Base & {
  kind: 'server';
  report: Report | null;
  faults: ServerFault[];
  ignored: ServerFault[];
  listening: boolean;
  outdated: boolean;
  older: boolean;
  computer: string | null;
};

/** A server's load at one time as a machine's charts draw it, `memory` in bytes; null where its
 * report did not measure it. */
interface ServerPoint {
  at: string;
  cpu: number | null;
  memory: number | null;
  read: number | null;
  write: number | null;
  receive: number | null;
  send: number | null;
}

export type CommandOf = 'container' | 'unit';
export type CommandAction = 'start' | 'stop' | 'restart' | 'logs';

/** What was asked of a server: `unheard` was never taken, `lost` never told how it ended. */
export interface ServerCommand {
  id: number;
  of: CommandOf;
  action: CommandAction;
  name: string;
  state: 'waiting' | 'running' | 'done' | 'failed' | 'unheard' | 'lost';
  asked_at: string;
  ended_at: string | null;
  code: number | null;
  output?: string;
}

export type Watch = Address | Tunnel | Job | Server;

export interface Outage {
  id: number;
  began_at: string;
  ended_at: string | null;
  error: string;
  detail: string;
}

/** One watch opened, with the secret address a job or a server reports to, and a server's
 * commands last asked. */
export type Opened<W extends Watch = Watch> = W & {
  address: string | null;
  outages: Outage[];
  commands?: ServerCommand[];
  points?: ServerPoint[];
};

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

/** Where a server reads the script that installs Ponistra's agent there, with a one-time code
 * made just now. */
export function useAgentInstall() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => postJson<{ install: string }>('/api/computers/server'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['computers'] }),
  });
}

export const useMade = () =>
  useWatchChange((given: object) => postJson<Opened>('/api/watches', given));

export const useChanged = () =>
  useWatchChange(({ id, ...given }: { id: number } & Record<string, unknown>) =>
    patchJson<Opened>(`/api/watches/${id}`, given),
  );

/** Asks a server without Ponistra OS for a command, which its listener takes within seconds. */
export const useServerAction = (server: number) =>
  useWatchChange((given: { of: CommandOf; action: CommandAction; name: string }) =>
    postJson<ServerCommand>(`/api/watches/${server}/commands`, given),
  );

/** One command asked of a server, with what it printed; the commands are followed live. */
export function useServerCommand(server: number, command: number | null) {
  return useQuery({
    queryKey: [...KEY, String(server), 'commands', command],
    queryFn: () => getJson<ServerCommand>(`/api/watches/${server}/commands/${command}`),
    enabled: command !== null,
  });
}

/** Ignores a server's fault by its key, or hears it again. */
export const useFaultIgnored = (server: number) =>
  useWatchChange(({ key, ignored }: { key: string; ignored: boolean }) =>
    patchJson<Opened>(`/api/watches/${server}`, ignored ? { ignore: key } : { heed: key }),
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

/** A watch's state with its words and since when: paused, waiting, up or down with why. */
export function useWatchSaid() {
  const { t, formatDate } = useI18n();
  const said = useSaid();
  return (watch: Base): Said => {
    const since = watch.since && `${t('watches.since')} ${formatDate(watch.since)}`;
    const label = (words: string) => [words, since].filter(Boolean).join(' · ');
    if (watch.paused) return { state: 'off', label: t('watches.paused') };
    if (watch.state === 'down')
      return { state: 'unreachable', label: label(said(watch.error, watch.detail)) };
    return {
      state: watch.state === 'up' ? 'ok' : 'busy',
      label: label(t(`watches.state.${watch.state}`)),
    };
  };
}

export const isDown = (watch: Base) => !watch.paused && watch.state === 'down';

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

export const hrefOf = (server: Server) => `/computers/servers/${server.id}`;

/** A server's state with its words: a watch's, critical while one of its faults is, with its
 * system and when it was last heard from. */
export function useServerSaid() {
  const { t, formatDate } = useI18n();
  const watchSaid = useWatchSaid();
  const said = useSaid();
  return (server: Server): Said => {
    const now = watchSaid(server);
    const critical =
      !server.paused &&
      server.state === 'up' &&
      server.faults.filter((each) => each.severity === 'critical');
    const words = [
      critical && critical.length
        ? critical.map((each) => said(each.kind, each.detail, each.name)).join(' · ')
        : now.label,
      server.state !== 'up' &&
        server.heard_at &&
        `${t('computers.seen')} ${formatDate(server.heard_at)}`,
    ];
    return {
      state: critical && critical.length ? 'critical' : now.state,
      label: words.filter(Boolean).join(' · '),
    };
  };
}
