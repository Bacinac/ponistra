import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { ArrowDownToLine, Download, Play, RotateCw, Square, type LucideIcon } from 'lucide-react';
import { useParams } from 'react-router';
import { ApiError, answered, csrfToken, deleteJson, getJson, postJson, putJson } from '../api';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import type { Said } from '../machines/Line';
import type { Point } from '../machines/points';
import { codeText, errorMessage } from '../tree';

/** A Docker host as the administrator sees it: the location it is, and the line its account's
 * `authorized_keys` takes for Ponistra's key. */
export interface DockerHost {
  location: string;
  name: string;
  address: string;
  public_key: string;
  authorized: string;
}

/** A host's daemon; a guest's names its machine and itself instead of a location's address. */
interface Reached extends Partial<DockerHost> {
  name: string;
  computer?: string;
  guest?: string;
  version: string;
  api: string;
  os: string;
  arch: string;
  cpus: number | null;
  memory: number | null;
  containers: { running: number; stopped: number; paused: number };
  images: number;
  disk: HostDisk | null;
  /** What its containers took over the last day. */
  history: Point[];
}

/** What containers take now, `cpu` in percent of the whole host. */
export interface Usage {
  cpu: number;
  memory: number;
  network: number;
}

export interface Counts {
  total: number;
  running: number;
  failed: number;
}

/** A port Docker opens for a container: at the guest's address, with the names its site's network
 * publishes it under; none for a port it opens without publishing. */
export interface Door {
  address: string;
  port: number;
  protocol: string;
  published: string[];
  scheme: string;
}

export interface Container {
  id: string;
  name: string;
  /** The name people gave it; absent where compose lists a folder's containers. */
  title?: string;
  image: string;
  state: string;
  status: string;
  /** It restarts over and over, is dead or unhealthy, or ended with an error. */
  failed: boolean;
  created?: string | null;
  project?: string;
  service: string;
  health?: string;
  ports: string[];
  /** Given only for a guest's containers. */
  doors?: Door[];
  usage?: Usage | null;
}

/** The containers of one compose project, or those outside any under an empty name. */
export interface Project {
  name: string;
  title: string;
  /** Where compose makes them again from; null where it would not find the same stack. */
  folder: string | null;
  /** The containers compose removes as it brings the stack up, as its files do not name them. */
  strays: string[];
  verbs: Verb[];
  counts: Counts;
  usage: Usage | null;
  containers: Container[];
}

/** One container with all its record tells, but for the values of its environment. */
export interface Detail extends Omit<Container, 'status' | 'ports'> {
  image_id: string;
  project: string;
  folder: string;
  started: string | null;
  finished: string | null;
  exit_code: number | null;
  out_of_memory: boolean;
  error: string;
  health: string;
  health_said: string;
  restarts: number;
  restart_policy: string;
  command: string[];
  user: string;
  working_dir: string;
  privileged: boolean;
  memory_limit: number | null;
  cpu_limit: number | null;
  ports: { inside: string; outside: string[] }[];
  network_mode: string;
  networks: { name: string; address: string }[];
  mounts: { kind: string; source: string; target: string; writable: boolean }[];
  environment: string[];
  labels: Record<string, string>;
  history: Point[];
}

export interface Image {
  id: string;
  tags: string[];
  size: number | null;
  created: string | null;
  used: boolean;
}

export interface Volume {
  id: string;
  name: string;
  driver: string;
  created: string | null;
  project: string;
  used: boolean;
}

export interface Network {
  id: string;
  name: string;
  driver: string;
  scope: string;
  created: string | null;
  project: string;
  used: boolean;
  built_in: boolean;
}

interface Stack {
  file: string | null;
  containers: Container[];
  said: string[];
  /** Whether Up would change the stack, but for starting what is stopped; null while the host
   * cannot tell. */
  changed: boolean | null;
}

export const KINDS = ['containers', 'images', 'volumes', 'networks'] as const;
export type Kind = (typeof KINDS)[number];
export type Held = { stacks: Project[] } & { images: Image[] } & { volumes: Volume[] } & {
  networks: Network[];
};
export const VERBS = ['up', 'pull', 'restart', 'stop', 'down'] as const;
export type Verb = (typeof VERBS)[number] | 'start';

/** A verb that would change nothing on the stack as it stands; `up` changes nothing only where
 * the host told that compose would apply nothing but starting what is stopped. */
export function idle(
  verb: Verb,
  { total, running }: Pick<Counts, 'total' | 'running'>,
  changed?: boolean | null,
): boolean {
  if (verb === 'up') return changed === false && total > 0 && running === total;
  if (verb === 'start') return total > 0 && running === total;
  if (verb === 'restart' || verb === 'stop') return running === 0;
  if (verb === 'down') return total === 0;
  return false;
}
export const PRUNED = ['containers', 'images', 'volumes', 'networks', 'builder'] as const;
export type Pruned = (typeof PRUNED)[number];

/** Every query of this module begins so, which the live area `containers` reads again. */
export const CONTAINERS = 'containers';
const HOSTS = [CONTAINERS, 'hosts'];
/** A Docker host as the pages name it: a location's id, or `<machine id>/<guest>` for a guest of
 * a Ponistra OS machine, whose Docker comes over the machine's link (DT9). */
export const guestHost = (computer: string, guest: string) => `${computer}/${guest}`;
export const isGuestHost = (host: string) => host.includes('/');
export const hostHref = (host: string) => `/computers/containers/${host}`;
/** Where a host's containers are reached from: a guest's page, as a container is reached through
 * its guest (IF6), or a location's own page of Docker. */
export const pageOf = (host: string) => {
  const [computer, guest] = host.split('/');
  return guest === undefined
    ? hostHref(host)
    : `/computers/${computer}/guests/${encodeURIComponent(guest)}`;
};
export const containerHref = (host: string, name: string) =>
  `${hostHref(host)}/c/${encodeURIComponent(name)}`;
const base = (host: string) => {
  const [computer, guest] = host.split('/');
  return guest === undefined
    ? `/api/containers/hosts/${host}`
    : `/api/containers/guests/${computer}/${encodeURIComponent(guest)}`;
};

export function useDockerHosts(enabled = true) {
  return useQuery({
    queryKey: HOSTS,
    queryFn: () =>
      getJson<{ hosts: DockerHost[]; candidates: { id: string; name: string }[] }>(
        '/api/containers/hosts',
      ),
    enabled,
    retry: false,
  });
}

/** One Docker host's line: its containers counted, the failed ones, and the shares they take of
 * it, null while nothing tells; or why it gave none. A guest names its machine and itself. */
/** The disk of the folder a host's location opens at, `used` and `size` in bytes. */
export interface HostDisk {
  name: string;
  used: number;
  size: number;
  share: number;
}

export interface HostLine {
  host: string;
  name: string;
  computer?: string;
  guest?: string;
  /** Someone stopped the guest, which is no failure. */
  stopped?: boolean;
  counts?: Counts;
  failed?: Container[];
  cpu?: number | null;
  /** What its containers hold of what the host has, in bytes. */
  memory?: { used: number; total: number } | null;
  network?: number | null;
  disk?: HostDisk | null;
  error?: string;
  detail?: string;
}

// The backend samples the containers once a minute.
const EVERY = 60_000;

/** Every Docker host the user reaches, those with a failure first, or only a machine's guests. */
export function useEverywhere(computer?: string, client?: QueryClient) {
  return useQuery(
    {
      queryKey: [CONTAINERS, 'all', computer ?? ''],
      queryFn: () =>
        getJson<{ hosts: HostLine[] }>(
          `/api/containers/all${computer ? `?${new URLSearchParams({ computer }).toString()}` : ''}`,
        ),
      refetchInterval: EVERY,
      retry: false,
    },
    client,
  );
}

export function useReached(host: string, enabled = true) {
  return useQuery({
    queryKey: [CONTAINERS, 'host', host],
    queryFn: () => getJson<Reached>(base(host)),
    enabled,
    refetchInterval: EVERY,
    retry: false,
  });
}

/** The host's containers by stack, those with a failure first. */
export function useStacks(host: string, enabled = true) {
  return useQuery({
    queryKey: [CONTAINERS, 'held', host, 'containers'],
    queryFn: () => getJson<{ stacks: Project[] }>(`${base(host)}/containers`),
    select: (data) => data.stacks,
    enabled,
    refetchInterval: EVERY,
    retry: false,
  });
}

export function useContainer(host: string, name: string) {
  return useQuery({
    queryKey: [CONTAINERS, 'one', host, name],
    queryFn: () => getJson<Detail>(`${base(host)}/containers/${encodeURIComponent(name)}`),
    refetchInterval: EVERY,
    retry: false,
  });
}

export const environmentOf = (host: string, name: string) =>
  postJson<{ environment: Record<string, string> }>(
    `${base(host)}/containers/${encodeURIComponent(name)}/environment`,
  );

/** How many of what a prune of each sort would remove, read with the tab's own list. */
export function usePrunable(host: string, kind: Kind) {
  return useQuery({
    queryKey: [CONTAINERS, 'held', host, kind],
    queryFn: () => getJson<{ prunable: Partial<Record<Pruned, number>> }>(`${base(host)}/${kind}`),
    select: (data) => data.prunable,
    retry: false,
  });
}

export function useHeld<K extends Exclude<Kind, 'containers'>>(host: string, kind: K) {
  return useQuery({
    queryKey: [CONTAINERS, 'held', host, kind],
    queryFn: () => getJson<Pick<Held, K>>(`${base(host)}/${kind}`),
    retry: false,
  });
}

export function useStack(host: string, path: string, enabled: boolean, listedAt: number) {
  return useQuery({
    queryKey: [CONTAINERS, 'stack', host, path, listedAt],
    placeholderData: (previous, query) =>
      query?.queryKey[2] === host && query.queryKey[3] === path ? previous : undefined,
    queryFn: () =>
      getJson<Stack>(`${base(host)}/stack?${new URLSearchParams({ path }).toString()}`),
    // Read once the folder is: the stack follows each time it is listed again.
    enabled: enabled && listedAt > 0,
    retry: false,
  });
}

/** Whether Up would change a stack the list shows by its name. */
export function usePending(host: string, name: string, enabled: boolean) {
  return useQuery({
    queryKey: [CONTAINERS, 'pending', host, name],
    queryFn: () => getJson<{ changed: boolean | null }>(projectPath(host, name)),
    select: (data) => data.changed,
    enabled,
    retry: false,
  });
}

/** A change on a host; what it changed comes back through the live area as the daemon tells. */
export function useDockerChange<V, R>(mutationFn: (variables: V) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [CONTAINERS] }),
  });
}

export const act = (host: string, container: string, action: string) =>
  postJson(`${base(host)}/containers/${encodeURIComponent(container)}/${action}`);

/** The name people read of a stack or a container of the host, `''` for its own again. */
export const rename = (host: string, kind: 'stack' | 'container', name: string, title: string) =>
  putJson(`${base(host)}/titles`, { kind, name, title });

export const removeHeld = (host: string, kind: Kind, ref: string) =>
  deleteJson(`${base(host)}/${kind}/${encodeURIComponent(ref)}`);

export const prune = (host: string, kind: Pruned) =>
  postJson<{ removed: number; reclaimed: number }>(`${base(host)}/prune`, { kind });

export const logsPath = (host: string, container: string, tail: number) =>
  `${base(host)}/containers/${encodeURIComponent(container)}/logs?tail=${tail}`;

export const stackPath = (host: string, path: string) =>
  `${base(host)}/stack?${new URLSearchParams({ path }).toString()}`;

export const projectPath = (host: string, name: string) =>
  `${base(host)}/stacks/${encodeURIComponent(name)}`;

/** Reads what the response sends as it comes, each piece of text to `heard`, until it ends or
 * `signal` aborts it. A change asks the confirmation first, as the streamed request cannot. */
export async function streamed(
  path: string,
  heard: (text: string) => void,
  signal: AbortSignal,
  body?: unknown,
): Promise<void> {
  if (body !== undefined) await postJson('/api/containers/confirm');
  const response = await answered(path, {
    method: body === undefined ? 'GET' : 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken() },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const refused = await response.json().catch(() => ({}));
    throw new ApiError(path, response.status, refused.error, refused.detail);
  }
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    heard(value);
  }
}

/** What a host in the list of every host gave instead of its containers. */
export const hostError = (host: HostLine, t: (key: MessageKey) => string) =>
  [codeText(host.error ?? '', t), host.detail].filter(Boolean).join('\n');

/** The error as the page says it, and below it what Docker or compose said in its own words. */
export function dockerError(error: Error, t: (key: MessageKey) => string): string {
  const said = errorMessage(error, t);
  return error instanceof ApiError && error.detail ? `${said}\n${error.detail}` : said;
}

export const failing = (host: HostLine) =>
  !host.stopped && (!host.counts || host.counts.failed > 0);

/** A Docker host's state with its words: stopped, out of reach, failing containers or running. */
export function useHostSaid() {
  const { t, formatNumber } = useI18n();
  return (host: HostLine): Said => {
    if (host.stopped) return { state: 'stopped', label: t('docker.hostStopped') };
    if (!host.counts) return { state: 'unreachable', label: hostError(host, t) };
    if (host.counts.failed > 0)
      return {
        state: 'critical',
        label: `${t('docker.failed')}: ${formatNumber(host.counts.failed)}`,
      };
    return { state: 'running', label: t('machine.guest.status.Running') };
  };
}

/** The host a page's address names. */
export function useHostParam() {
  const { location, computer, guest } = useParams();
  return computer && guest ? guestHost(computer, guest) : (location ?? '');
}

export const VERB_ICONS: Record<Verb, LucideIcon> = {
  up: Play,
  pull: Download,
  restart: RotateCw,
  stop: Square,
  down: ArrowDownToLine,
  start: Play,
};

/** A container's state with its words: failed, running, stopped on purpose, made or under way. */
export function useContainerSaid() {
  const { t } = useI18n();
  return (container: Pick<Container, 'state' | 'failed'> & { status?: string }): Said => {
    const { state, failed } = container;
    // Docker says unhealthy only in its status, the container's state being running all the same.
    const shown = failed && state === 'running' ? 'unhealthy' : state;
    const label = [t(`docker.state.${shown}` as 'docker.state.running'), container.status]
      .filter(Boolean)
      .join(' · ');
    if (failed || shown === 'dead') return { state: 'critical', label };
    if (shown === 'running') return { state: 'running', label };
    if (shown === 'exited' || shown === 'paused') return { state: 'stopped', label };
    return { state: shown === 'created' ? 'off' : 'busy', label };
  };
}
