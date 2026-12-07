import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, answered, csrfToken, deleteJson, getJson, postJson } from '../api';
import type { MessageKey } from '../i18n/hr';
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
export interface Reached extends Partial<DockerHost> {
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
}

export interface Container {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  /** It restarts over and over, is dead or unhealthy, or ended with an error. */
  failed: boolean;
  created?: string | null;
  project?: string;
  service: string;
  folder?: string;
  health?: string;
  ports: string[];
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

export interface Stack {
  file: string | null;
  containers: Container[];
  said: string[];
}

export const KINDS = ['containers', 'images', 'volumes', 'networks'] as const;
export type Kind = (typeof KINDS)[number];
export type Held = { containers: Container[] } & { images: Image[] } & { volumes: Volume[] } & {
  networks: Network[];
};
export const VERBS = ['up', 'pull', 'restart', 'stop', 'down'] as const;
export type Verb = (typeof VERBS)[number];
export const PRUNED = ['containers', 'images', 'volumes', 'networks', 'builder'] as const;
export type Pruned = (typeof PRUNED)[number];

/** Every query of this module begins so, which the live area `containers` reads again. */
export const CONTAINERS = 'containers';
export const HOSTS = [CONTAINERS, 'hosts'];
/** A Docker host as the pages name it: a location's id, or `<machine id>/<guest>` for a guest of
 * a Ponistra OS machine, whose Docker comes over the machine's link (DT9). */
export const guestHost = (computer: string, guest: string) => `${computer}/${guest}`;
export const isGuestHost = (host: string) => host.includes('/');
export const hostHref = (host: string) => `/computers/containers/${host}`;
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

/** One Docker host's containers in the list of every host, the failed ones first, or why it gave
 * none; a guest names its machine and itself. */
export interface HostContainers {
  host: string;
  name: string;
  computer?: string;
  guest?: string;
  containers?: Container[];
  counts?: { total: number; running: number; failed: number };
  error?: string;
  detail?: string;
}

/** Every Docker host the user reaches, those with a failure first, or only a machine's guests. */
export function useEverywhere(computer?: string) {
  return useQuery({
    queryKey: [CONTAINERS, 'all', computer ?? ''],
    queryFn: () =>
      getJson<{ hosts: HostContainers[] }>(
        `/api/containers/all${computer ? `?${new URLSearchParams({ computer }).toString()}` : ''}`,
      ),
    retry: false,
  });
}

/** What a running container takes: `cpu` in percent of one core, `memory` in bytes. */
export interface Usage {
  cpu: number;
  memory: number;
}

const USAGE_EVERY = 10_000;

/** What each running container of the host takes, by its id, asked again and again only while a
 * list shows it. */
export function useUsage(host: string, enabled: boolean) {
  return useQuery({
    queryKey: ['container-usage', host],
    queryFn: () => getJson<{ usage: Record<string, Usage> }>(`${base(host)}/usage`),
    select: (data) => data.usage,
    enabled,
    refetchInterval: USAGE_EVERY,
    retry: false,
  });
}

export function useReached(host: string, enabled = true) {
  return useQuery({
    queryKey: [CONTAINERS, 'host', host],
    queryFn: () => getJson<Reached>(base(host)),
    enabled,
    retry: false,
  });
}

export function useHeld<K extends Kind>(host: string, kind: K) {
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

export const removeHeld = (host: string, kind: Kind, ref: string) =>
  deleteJson(`${base(host)}/${kind}/${encodeURIComponent(ref)}`);

export const prune = (host: string, kind: Pruned) =>
  postJson<{ removed: number; reclaimed: number }>(`${base(host)}/prune`, { kind });

export const logsPath = (host: string, container: string, tail: number) =>
  `${base(host)}/containers/${encodeURIComponent(container)}/logs?tail=${tail}`;

export const stackPath = (host: string, path: string) =>
  `${base(host)}/stack?${new URLSearchParams({ path }).toString()}`;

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
export const hostError = (host: HostContainers, t: (key: MessageKey) => string) =>
  [codeText(host.error ?? '', t), host.detail].filter(Boolean).join('\n');

/** The error as the page says it, and below it what Docker or compose said in its own words. */
export function dockerError(error: Error, t: (key: MessageKey) => string): string {
  const said = errorMessage(error, t);
  return error instanceof ApiError && error.detail ? `${said}\n${error.detail}` : said;
}
