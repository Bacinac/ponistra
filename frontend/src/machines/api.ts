import {
  QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import type { Language } from '../i18n';
import type {
  Alert,
  AlertKind,
  BackupDisk,
  BackupStatus,
  CarrierHistory,
  Copy,
  Dataset,
  Firewall,
  Group,
  Guest,
  GuestClass,
  GuestNetworkState,
  GuestUpdates,
  GuestUsage,
  GuestVlan,
  HardwareState,
  History,
  ImageStatus,
  Iso,
  JournalPage,
  Keep,
  Machine,
  Network,
  NetworkState,
  PairState,
  PonistraLink,
  Pool,
  PoolHistory,
  PoolState,
  PressureNow,
  Recipe,
  Resources,
  RestartReason,
  Rule,
  ScrubEvery,
  SiteState,
  Snapshot,
  SnapshotFile,
  Standby,
  StandbyCopy,
  StandbyMode,
  Target,
  Task,
  UpsState,
} from './contract';

/** A machine's API (ponistra-os `agent/API.md`), reached at `base`: `/api` on the machine's own
 * page, a path through Ponistra in the Computers module. */
export interface MachineApi {
  base: string;
  /** Through Ponistra (C4.8): what only the machine's own page may do, enrolling it in a Ponistra
   * or leaving one, is left out. */
  throughPonistra?: boolean;
  get<T>(path: string): Promise<T>;
  send<T>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T>;
  /** A file sent as it is, telling `progress` the share sent so far. */
  upload<T>(path: string, file: Blob, progress: (share: number) => void): Promise<T>;
  /** Through Ponistra only: the other servers it can join to this one as keepers of standby
   * copies, and the joining of one, its token passed between the two by Ponistra. */
  targets?: { offered(): Promise<Offered[]>; join(computer: string): Promise<Target> };
}

/** A server Ponistra can join as a keeper of standby copies, `name` its host name. */
export interface Offered {
  id: string;
  name: string;
  title: string;
}

export class MachineError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** The answer's body as the agent gave it, null where it was not JSON. */
    readonly answer: Record<string, unknown> | null = null,
  ) {
    super(message);
  }
}

/** Where the page leaves for a navigation of the agent's, apart so a test can follow it. */
export const browser = { assign: (url: string) => location.assign(url) };

/** `unauthorized` hears every 401, so the page can ask for the sign-in again. */
export function machineApi(base: string, unauthorized: () => void = () => {}): MachineApi {
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await fetch(`${base}${path}`, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 401) unauthorized();
    if (!response.ok) {
      const answer = await response.json().catch(() => null);
      const message =
        answer && typeof answer.error === 'string' ? answer.error : response.statusText;
      throw new MachineError(response.status, message || String(response.status), answer);
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }
  return {
    base,
    get: (path) => call('GET', path),
    send: (method, path, body) => call(method, path, body),
    upload: (path, file, progress) =>
      new Promise((resolve, reject) => {
        // fetch reports no upload progress; an ISO takes minutes.
        const request = new XMLHttpRequest();
        request.open('POST', `${base}${path}`);
        request.setRequestHeader('Content-Type', 'application/octet-stream');
        request.upload.onprogress = (event) => {
          if (event.lengthComputable) progress(event.loaded / event.total);
        };
        request.onerror = () => reject(new MachineError(0, request.statusText || 'network error'));
        request.onload = () => {
          if (request.status === 401) unauthorized();
          let answer: { error?: unknown } | null = null;
          try {
            answer = JSON.parse(request.responseText);
          } catch {
            answer = null;
          }
          if (request.status >= 200 && request.status < 300) resolve(answer as never);
          else {
            const message = typeof answer?.error === 'string' ? answer.error : request.statusText;
            reject(new MachineError(request.status, message || String(request.status)));
          }
        };
        request.send(file);
      }),
  };
}

export function newMachineQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (count, error) =>
          count < 2 && !(error instanceof MachineError && error.status < 500),
      },
    },
  });
}

export const MachineContext = createContext<MachineApi | null>(null);

/** The account the machine's pages run as: the signed-in one on the machine's own page, the
 * Ponistra account through Ponistra; empty while unknown. */
export const MachineAccount = createContext('');

export function useMachineApi(): MachineApi {
  const api = useContext(MachineContext);
  if (!api) throw new Error('useMachineApi called outside MachineContext');
  return api;
}

export const GROUPS = [
  'workspaces',
  'apps',
  'services',
  'build',
] as const satisfies readonly Group[];
export type RecipeGroup = (typeof GROUPS)[number];

/** Only a recipe of this group takes an `owner`, the account its console and files open for. */
export const OWNED: RecipeGroup = 'workspaces';

/** An ISO's name: letters, digits, dots, underscores and dashes, at most 63. */
export const ISO_NAME = /^[A-Za-z0-9._-]{1,63}$/;

export const CLASSES = ['production', 'work', 'build'] as const satisfies readonly GuestClass[];

export const SPANS = ['90m', '24h', '7d', '30d'] as const;
export type Span = (typeof SPANS)[number];

export const diskSelfTestPath = (disk: string) => `/v1/disks/${encodeURIComponent(disk)}/selftest`;

export const SCRUB_EVERY = ['monthly', 'quarterly'] as const satisfies readonly ScrubEvery[];

export const RULE_ACTIONS = ['allow', 'drop', 'reject'] as const;
export type RuleAction = (typeof RULE_ACTIONS)[number];
export const PROTOCOLS = ['', 'tcp', 'udp', 'icmp4', 'icmp6'] as const;
export type Protocol = (typeof PROTOCOLS)[number];

/* The agent's network package still writes these fields as bare strings (R6.1). */
export type AddressMode = 'dhcp' | 'static' | 'none';
export interface FirewallRule extends Omit<Rule, 'action' | 'protocol'> {
  action: RuleAction;
  protocol?: Protocol;
}
export interface FirewallSettings extends Omit<
  Firewall,
  'ingress_default' | 'egress_default' | 'ingress' | 'egress'
> {
  ingress_default: RuleAction;
  egress_default: RuleAction;
  ingress: FirewallRule[];
  egress: FirewallRule[];
}

export type GuestAction = 'start' | 'stop' | 'restart';

/** A guest's name is a hostname label: letters, digits and dashes, at most 63, not a number. */
export const GUEST_NAME = /^(?!\d+$)[A-Za-z0-9-]{1,63}$/;

/** A guest the agent is still making: from a recipe, its setup, or an import. */
const UNDERWAY = ['Creating', 'Setting up', 'Importing'];

export const underway = (guest: Guest) => UNDERWAY.includes(guest.status);

export function guestClass(guest: Guest): GuestClass | undefined {
  return CLASSES.find((each) => guest.profiles?.includes(each));
}

/** The group chosen for the guest, else its recipe's, or for a guest no recipe of the catalogue made (an import, a restore) the
 * group its owner or class points to. */
export function guestGroup(guest: Guest, recipes: Recipe[]): RecipeGroup | 'other' {
  if (guest.group) return guest.group;
  const recipe = recipes.find((each) => each.id === guest.recipe);
  if (recipe?.group) return recipe.group;
  if (guest.owner) return OWNED;
  return guestClass(guest) === 'build' ? 'build' : 'other';
}

/** A guest whose console and files open only for its owner, who is someone else. */
export const foreign = (guest: Guest, account: string) =>
  !!guest.owner && !!account && guest.owner !== account;

export const KEEPS = [
  'hourly',
  'daily',
  'weekly',
  'monthly',
] as const satisfies readonly (keyof Keep)[];

/** A snapshot policy as an agent before retention.Keep writes it, `hourly=24 daily=7`: the page
 * shows it and writes none to that agent. */
export const olderKeep = (keep: unknown): keep is string => typeof keep === 'string';

/** A guest's snapshot policy; an agent before retention.Keep names it `snapshot_policy`. */
export const guestKeep = (guest: Guest): Keep | string | null =>
  'keep' in guest ? guest.keep : ((guest as { snapshot_policy?: string }).snapshot_policy ?? null);

/** How often a guest is copied: hours, nightly windows in days, or never. */
export const BACKUP_EVERY = /^(?:never|(?:[1-9]|1\d|2[0-3])h|(?:[1-9]|[1-5]\d|60)d)$/;

export const STARTS = ['auto', 'manual'] as const satisfies readonly StandbyMode[];

const key = (api: MachineApi, path: string) => ['machine', api.base, path];

function useMachineQuery<T>(
  path: string,
  options: Omit<UseQueryOptions<T, Error, T>, 'queryKey' | 'queryFn'> = {},
) {
  const api = useMachineApi();
  return useQuery<T, Error, T>({
    queryKey: key(api, path),
    queryFn: () => api.get<T>(path),
    ...options,
  });
}

// Polling watches what runs on the machine (a health check, an image job, a guest being made, a
// task) and the agent's minute samples, which change by the minute and announce nothing.
const WATCH = 2000;
const MINUTE = 60_000;

export const useMachine = () => useMachineQuery<Machine>('/v1/machine');

export const useResources = () =>
  useMachineQuery<Resources>('/v1/resources', { refetchInterval: MINUTE });

export const useImage = () =>
  useMachineQuery<ImageStatus>('/v1/image', {
    refetchInterval: (query) => {
      const job = query.state.data?.job;
      return job && !job.finished_at ? WATCH : false;
    },
  });

export const useNetwork = (enabled = true) =>
  useMachineQuery<NetworkState>('/v1/network', {
    enabled,
    refetchInterval: (query) => (query.state.data?.pending ? WATCH : false),
  });

export const useSiteState = (enabled = true) =>
  useMachineQuery<SiteState>('/v1/site', { enabled, retry: false });

export const useCarrier = (enabled = true) =>
  useMachineQuery<CarrierHistory>('/v1/network/carrier', {
    enabled,
    retry: false,
    refetchInterval: MINUTE,
  });

/** Watched closely while an order to take the addresses is still asking the peer. */
export const usePair = (watching: boolean) =>
  useMachineQuery<PairState>('/v1/pair', { refetchInterval: watching ? WATCH : MINUTE });

/** Every reason the machine's agent has against a restart now, the ones it holds against
 * staging an image among them (`pair`); none on a workstation. `outdated` is an agent that
 * does not say, on a machine that holds its pair's addresses. */
export function useRestartReasons(base: boolean): { reasons: RestartReason[]; outdated: boolean } {
  const ready = useMachineQuery<{ ready: boolean; reasons: RestartReason[] | null }>(
    '/v1/machine/restart',
    {
      enabled: base,
      refetchInterval: (query) =>
        query.state.data?.reasons?.some((each) => each.kind === 'busy') ? WATCH : MINUTE,
    },
  );
  const pair = usePair(false).data;
  return {
    reasons: ready.data?.reasons ?? [],
    outdated: unsupported(ready.error) && pair?.role === 'active' && !!pair.config?.peer?.length,
  };
}

export const useFirewall = (name: string) =>
  useMachineQuery<FirewallSettings>(`${guestPath(name)}/firewall`);

export const usePonistra = () =>
  useMachineQuery<PonistraLink>('/v1/ponistra', {
    refetchInterval: (query) => (query.state.data?.state === 'connecting' ? WATCH : MINUTE),
  });

export const useRecipes = () => useMachineQuery<Recipe[]>('/v1/recipes');

export const useGuestUsage = () => useMachineQuery<GuestUsage>('/v1/guest-resources');

export const useNetworks = () => useMachineQuery<Network[]>('/v1/guest-networks');

export const useGuestVlans = () =>
  useMachineQuery<GuestVlan[]>('/v1/guest-vlans', { retry: false });

export const useGuestNetwork = (name: string) =>
  useMachineQuery<GuestNetworkState>(`/v1/guests/${encodeURIComponent(name)}/network`, {
    retry: false,
  });

export const useIsos = () => useMachineQuery<Iso[]>('/v1/isos');

export const useImportKey = () =>
  useMachineQuery<{ public_key: string }>('/v1/imports/proxmox/key');

export const useGuests = () =>
  useMachineQuery<Guest[]>('/v1/guests', {
    refetchInterval: (query) => (query.state.data?.some(underway) ? WATCH : false),
  });

export const useGuest = (name: string) =>
  useMachineQuery<Guest>(`/v1/guests/${encodeURIComponent(name)}`, {
    refetchInterval: (query) => (query.state.data && underway(query.state.data) ? WATCH : false),
  });

/** 409 for a guest that cannot be asked: stopped, without apt, or a VM without Incus' agent. */
export const useGuestUpdates = (name: string, enabled = true) =>
  useMachineQuery<GuestUpdates>(`${guestPath(name)}/updates`, { enabled });

const WORK = 'guest.updates';

/** A guest's own security updates and their switch. Installing them can outlast the time Ponistra
 * waits for an answer, so the machine's task tells how that went. */
export function useUpdatesSwitch(guest: string) {
  const last = useTasks(guest).data?.find((task) => task.action === WORK);
  const working = last?.status === 'running';
  const updates = useGuestUpdates(guest, !working);
  const change = useMachineWrite((api, unattended: boolean) =>
    api.send<GuestUpdates>('PUT', `${guestPath(guest)}/updates`, { unattended }),
  );
  const outlasted = change.error instanceof MachineError && change.error.status === 504;
  return {
    updates,
    busy: working || change.isPending,
    set: change.mutate,
    error: !outlasted ? change.error : last?.error ? new Error(last.error) : null,
  };
}

/** The machine's image is older than what was asked of it. */
export const unsupported = (error: Error | null) =>
  error instanceof MachineError && (error.status === 404 || error.status === 405);

export const useSnapshots = (name: string) =>
  useMachineQuery<Snapshot[]>(`/v1/guests/${encodeURIComponent(name)}/snapshots`);

export const useAgent = () => useMachineQuery<{ status: string; version: string }>('/v1/health');

/** 503 until the agent has two samples: the page says it is still gathering. */
export const usePressure = (enabled = true) =>
  useMachineQuery<PressureNow>('/v1/pressure', { enabled, refetchInterval: MINUTE });

export const useHistory = (span: Span, guest?: string) =>
  useMachineQuery<History>(
    `/v1/pressure/history?${new URLSearchParams({ span, ...(guest ? { guest } : {}) })}`,
    { refetchInterval: MINUTE },
  );

export const useBackup = () =>
  useMachineQuery<BackupStatus>('/v1/backup', {
    refetchInterval: (query) => (query.state.data?.running ? WATCH : MINUTE),
  });

export const useBackupDisks = () => useMachineQuery<BackupDisk[]>('/v1/backup/disks');

export const useDatasets = () => useMachineQuery<Dataset[]>('/v1/datasets');

export const useCopies = (filter: { guest?: string; dataset?: string } = {}) =>
  useMachineQuery<Copy[]>(`/v1/backup/copies?${new URLSearchParams(filter)}`);

export const useStandbys = () => useMachineQuery<Standby[]>('/v1/transfer/standby');

export const useStandbyCopies = () => useMachineQuery<StandbyCopy[]>('/v1/transfer/copies');

export const useTargets = () => useMachineQuery<Target[]>('/v1/transfer/targets');

/** The servers Ponistra offers as keepers of copies; none on the machine's own page. */
export function useOffered() {
  const api = useMachineApi();
  return useQuery<Offered[], Error>({
    queryKey: [...key(api, '/v1/transfer/targets'), 'offered'],
    queryFn: () => api.targets!.offered(),
    enabled: !!api.targets,
  });
}

/** What names a machine to join as a keeper of copies: one Ponistra offers, or the token of its
 * Receive guests. */
export type Keeper = { computer: string } | { token: string };

export const joined = (api: MachineApi, keeper: Keeper) =>
  'computer' in keeper
    ? api.targets!.join(keeper.computer)
    : api.send<Target>('POST', '/v1/transfer/targets', keeper);

export const targetPath = (name: string) => `/v1/transfer/targets/${encodeURIComponent(name)}`;

/** `testing` follows a disk's self-test while it runs, which the machine announces nowhere. */
export const useHardware = (testing = false) =>
  useMachineQuery<HardwareState>('/v1/hardware', testing ? { refetchInterval: 15_000 } : {});

export const useUps = () =>
  useMachineQuery<UpsState>('/v1/ups', {
    retry: (count, error) => !unsupported(error) && count < 3,
    refetchInterval: (query) => (query.state.data?.power === 'battery' ? WATCH : MINUTE),
  });

/** An alert as Ponistra passes it on (`apps/computers/views.py`): `said` is its wording in each
 * language, absent on the machine's own page and when the agent sent no detail. */
/** An alert with Ponistra's words for it; an agent older than `kind` names none. */
export interface WordedAlert extends Omit<Alert, 'kind'> {
  kind?: AlertKind;
  said?: Record<Language, string> | null;
  brief?: Record<Language, { names: string[]; figures: string[] }> | null;
}

export const useAlerts = () =>
  useMachineQuery<WordedAlert[]>('/v1/alerts', { refetchInterval: MINUTE });

export const usePools = () => useMachineQuery<Pool[]>('/v1/pools');

export const usePoolHistory = (pool: string) =>
  useMachineQuery<PoolHistory[]>(
    `/v1/pools/history?${new URLSearchParams({ pool, span: '400d' })}`,
  );

export const useTasks = (target?: string) =>
  useMachineQuery<Task[]>(
    `/v1/tasks?${new URLSearchParams({ limit: '200', ...(target ? { target } : {}) })}`,
    {
      refetchInterval: (query) =>
        query.state.data?.some((task) => task.status === 'running') ? WATCH : false,
    },
  );

/** The journal's query: empty fields are left out, times are RFC 3339. */
interface JournalFilter {
  unit: string;
  priority: string;
  since: string;
  until: string;
}

const journalPath = (guest?: string) => (guest ? `${guestPath(guest)}/journal` : '/v1/journal');

export const useJournalUnits = (guest?: string, enabled = true) =>
  useMachineQuery<string[]>(`${journalPath(guest)}/units`, { enabled });

/** The machine's journal, or a running guest's, page by page as far back as is asked. */
export function useJournal(guest: string | undefined, filter: JournalFilter, enabled = true) {
  const api = useMachineApi();
  const path = journalPath(guest);
  return useInfiniteQuery<JournalPage, Error, InfiniteData<JournalPage>, unknown[], string | null>({
    queryKey: [...key(api, path), filter],
    queryFn: ({ pageParam }) => {
      const asked = new URLSearchParams(Object.entries(filter).filter(([, value]) => value));
      if (pageParam) asked.set('before', pageParam);
      return api.get<JournalPage>(`${path}?${asked}`);
    },
    initialPageParam: null,
    getNextPageParam: (last) => last.before ?? null,
    enabled,
  });
}

/** A directory of a snapshot or a copy, at the path of its `files` request. */
export const useFiles = (path: string) => useMachineQuery<SnapshotFile[]>(path);

/** A WebSocket's address for a path of the machine's API, on the page's own origin. */
export function socketUrl(api: MachineApi, path: string): string {
  const url = new URL(`${api.base}${path}`, window.location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.href;
}

/** A write to the machine, after which every query of this machine is read again. */
export function useMachineWrite<V, R = unknown>(
  write: (api: MachineApi, variables: V) => Promise<R>,
  onDone?: (answer: R) => void,
) {
  const api = useMachineApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (variables: V) => write(api, variables),
    onSuccess: (answer) => onDone?.(answer),
    onSettled: () => client.invalidateQueries({ queryKey: ['machine', api.base] }),
  });
}

/** Gives what `path` names the title people read, `""` taking it away. An agent older than the
 * title has no such route, or answers without the title as it skips the field. */
export const useRenamed = (path: string, onDone?: () => void) =>
  useMachineWrite(async (api, title: string) => {
    const answer = await api.send<{ title?: string } | null>('PUT', path, { title });
    if ((answer?.title ?? '') !== title) throw new MachineError(405, '');
  }, onDone);

export const poolPath = (name: string) => `/v1/pools/${encodeURIComponent(name)}`;

/** One pool's state read now, watched while it resilvers. */
export const usePoolState = (name: string, enabled: boolean) =>
  useMachineQuery<PoolState>(poolPath(name), {
    enabled,
    refetchInterval: (query) => (query.state.data?.resilver?.state === 'scanning' ? WATCH : false),
  });

/** A dataset's whole name is its path, slashes and all. */
export const datasetPath = (name: string) =>
  `/v1/datasets/${name.split('/').map(encodeURIComponent).join('/')}`;

export const linkPath = (name: string) => `/v1/network/links/${encodeURIComponent(name)}`;

export const guestPath = (name: string) => `/v1/guests/${encodeURIComponent(name)}`;

export const standbyPath = (guest: string) => `/v1/transfer/standby/${encodeURIComponent(guest)}`;

export const copyPath = (id: string) => `/v1/backup/copies/${encodeURIComponent(id)}`;

export const snapshotPath = (guest: string, snapshot: string) =>
  `${guestPath(guest)}/snapshots/${encodeURIComponent(snapshot)}`;
