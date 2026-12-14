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

export interface Machine {
  hostname: string;
  /** The name given to it for people, absent while there is none. */
  title?: string;
  machine_id: string;
  boot_id: string;
  booted_at: string;
  os: { name: string; image: string; version: string; variant: 'base' | 'desktop'; kernel: string };
  hardware: {
    vendor: string;
    product: string;
    version: string;
    serial: string;
    chassis: string;
    cpu: string;
    cpus: number;
    memory: number;
  };
  security: { secure_boot: boolean | null; tpm: string };
}

export type HealthState = 'checking' | 'green' | 'red' | 'waiting';

export interface Health {
  state: HealthState;
  failed_units: string[];
  faults: { name: string; text: string }[];
}

export interface Stall {
  avg10: number;
  avg60: number;
  avg300: number;
  total: number;
}

export interface Resources {
  load: [number, number, number];
  pressure: Partial<Record<Resource, { some: Stall; full: Stall }>>;
  memory: { total: number; available: number; swap_total: number; swap_free: number };
  filesystems: { path: string; size: number; free: number; avail: number }[];
  interfaces: {
    name: string;
    kind: string;
    mac: string;
    state: string;
    speed?: number;
    addresses: string[];
  }[];
}

export interface Deployment {
  image: string;
  version: string;
  digest: string;
  timestamp: string;
  pinned: boolean;
}

export type ImageAction = 'check' | 'update' | 'rollback' | 'role' | 'channel';

export type Role = 'server' | 'workstation';

export interface ImageJob {
  action: ImageAction;
  started_at: string;
  finished_at: string | null;
  target?: string;
  error?: string;
}

export const CHANNELS = ['stable', 'test'] as const;
export type Channel = (typeof CHANNELS)[number];

export interface ImageStatus {
  follows: string;
  /** Empty for an image followed by its version or digest. */
  channel: Channel | '';
  role: Role;
  staged_role?: Role;
  booted: Deployment | null;
  staged: Deployment | null;
  rollback: Deployment | null;
  rollback_queued: boolean;
  available: Deployment | null;
  job: ImageJob | null;
}

export const GROUPS = ['workspaces', 'apps', 'services', 'build'] as const;
export type RecipeGroup = (typeof GROUPS)[number];

export interface Recipe {
  id: string;
  title: string;
  description: string;
  group: RecipeGroup;
  kind: 'lxc' | 'vm';
  class: GuestClass;
  /** What a guest made from it gets unless New guest says otherwise; absent from an older agent. */
  resources?: { cpu: { cores: number }; memory: { limit: number } };
  disk: string;
  inputs: RecipeInput[] | null;
  /** What the guest's firewall lets in from its first start: `tcp/443 udp/51820`, or `any`. */
  open?: string;
  network?: string;
}

/** `iso` takes an ISO's name, `path` a directory of the host mounted into the guest, `port` a
 * wired port set aside for guests, `text` and `secret` one line matching `pattern`, `choice` the
 * `value` of one of its `options`. An input with a `default`, even an empty one, may be left out. */
export interface RecipeInput {
  name: string;
  title: string;
  type: 'iso' | 'path' | 'port' | 'text' | 'secret' | 'choice';
  pattern?: string;
  options?: { value: string; title: string }[];
  default?: string;
}

/** Only a recipe of this group takes an `owner`, the account its console and files open for. */
export const OWNED: RecipeGroup = 'workspaces';

export interface Network {
  name: string;
  type: string;
  managed: boolean;
}

export interface Iso {
  name: string;
  size: number;
  created_at: string;
}

/** An ISO's name: letters, digits, dots, underscores and dashes, at most 63. */
export const ISO_NAME = /^[A-Za-z0-9._-]{1,63}$/;

export const CLASSES = ['production', 'work', 'build'] as const;
export type GuestClass = (typeof CLASSES)[number];

/** A guest's processors in cores and memory in bytes, the same for a container and a VM; written
 * in steps of 0.5 GB (a multiple of 500 000 000, at least that). `cpu.set` pins it to those processors of the machine (`0-3`), `cores` being its
 * size; without one of its own `cpu.guarantee` is a container's class's and a VM's 1; `cpu.cap`
 * is absent for none.
 * A VM's `memory.guarantee` is its `limit`, and only a VM has `memory.hotplug`, how far its
 * memory grows while it runs (`0` for not at all). */
export interface GuestResources {
  cpu: { cores: number; set?: string; guarantee: number; cap?: number };
  memory: { guarantee: number; limit: number; hotplug?: number };
}

/** What `PUT /v1/guests/{name}` and `POST /v1/guests` take of the resources: a field left out
 * stays; `cpu.cap: 0` removes the cap. */
export interface GuestResourcesChange {
  cpu?: Partial<GuestResources['cpu']>;
  memory?: Partial<GuestResources['memory']>;
}

/** `PUT /v1/guests/{name}`; `restart` lets a running VM shut down and start again for what
 * Incus cannot change while it runs. */
export interface GuestSettingsChange {
  resources?: GuestResourcesChange;
  autostart?: boolean;
  title?: string;
  group?: RecipeGroup | '';
  description?: string;
  /** The guest's NICs as they are to be, all of them (`GuestNicChange`). */
  nics?: GuestNicChange[];
  restart?: boolean;
}

/** The address the agent wrote into a guest for a NIC; a static `address` has its prefix. */
export interface GuestIp {
  mode: 'dhcp' | 'static';
  address?: string;
  gateway?: string;
  dns?: string[];
}

/** A guest's NIC: `network` is `lan`, the machine's bridge, with `vlan` its tag there (absent
 * untagged), else a name of `GET /v1/guest-networks`; `interface` the guest's name for it while it
 * runs; `ip` absent while the guest's own setup stands. */
export interface GuestNic {
  name: string;
  network: string;
  vlan?: number;
  mac: string;
  interface?: string;
  addresses: string[];
  ip?: GuestIp;
}

/** One NIC in `PUT /v1/guests/{name}`: with a `name` a NIC of the guest, a field left out staying
 * (`network` without `vlan` is untagged); without one a new NIC; `ip` left out keeps it. */
export interface GuestNicChange {
  name?: string;
  network?: string;
  vlan?: number;
  mac?: string;
  ip?: GuestIp;
}

/** `GET /v1/guests/{name}/network`: `setup` is what the agent writes the addresses through now,
 * `''` with `reason` when it cannot. */
export interface GuestNetworkState {
  nics: GuestNic[];
  setup: '' | 'netplan' | 'networkd' | 'ifupdown';
  reason?: string;
}

/** A VLAN a NIC on `lan` can carry (`GET /v1/guest-vlans`), 0 the untagged LAN; in a site its
 * segment's name, subnet, gateway and DNS, outside one `vlan` alone. */
export interface GuestVlan {
  vlan: number;
  name?: string;
  subnet?: string;
  gateway?: string;
  dns?: string[];
}

/** `GET /v1/guest-resources`: what the guests that run or start with the machine are given
 * beside what it has; `memory.guests` is what its guests may use together. */
export interface GuestUsage {
  cpu: { machine: number; assigned: number; guaranteed: number; overcommitted: boolean };
  memory: {
    machine: number;
    guests: number;
    assigned: number;
    guaranteed: number;
    overcommitted: boolean;
  };
}

export interface Guest {
  name: string;
  /** The name people read instead of its own, while one is chosen. */
  title?: string;
  kind: 'lxc' | 'vm';
  recipe: string;
  status: string;
  description: string;
  profiles: string[];
  autostart: boolean;
  created_at: string;
  last_used_at: string;
  /** Absent from an agent older than the model: Ponistra OS needs an update. */
  resources?: GuestResources;
  memory: number;
  memory_peak: number;
  cpu_time: number;
  disk: Record<string, number> | null;
  addresses: { interface: string; address: string }[] | null;
  processes: number;
  snapshots: number;
  snapshot_policy: string;
  restored_from?: string;
  previous?: string;
  replaced_at?: string;
  error?: string;
  result?: string;
  /** The values its recipe declares as fields, by name, as `url` and `setup_code`. */
  outputs?: Record<string, string>;
  /** Another machine's guest, of which this is the copy. */
  standby_copy?: object;
  /** The account whose guest it is; empty for every account's. */
  owner?: string;
  /** The group chosen for it instead of its recipe's. */
  group?: RecipeGroup;
  /** Absent from an agent older than guests' networks: Ponistra OS needs an update. */
  nics?: GuestNic[];
}

/** Whether a running guest installs its security updates itself. */
export interface GuestUpdates {
  unattended: boolean;
  updated_at?: string;
  restart_since?: string;
}

export interface Snapshot {
  name: string;
  created_at: string;
  expires_at: string | null;
  stateful: boolean;
  size: number;
}

export interface Values {
  cpu_wait: number;
  memory_wait: number;
  memory_stall: number;
  io_wait: number;
  io_stall: number;
  cpu: number;
  memory: number;
  /** The part of `memory` that is no file cache, the one to hold against a cap; `0` where it was
   * not measured, absent from an older agent. */
  memory_used?: number;
  read: number;
  write: number;
  receive: number;
  send: number;
}

export type Resource = 'cpu' | 'memory' | 'io';

export interface PressureNow {
  at: string;
  machine: Values;
  guests: {
    name: string;
    kind: string;
    /** Absent from an older agent, whose `memory_limit` is a string such as `4GiB`. */
    cores?: number;
    memory_limit: number | string;
    values: Values;
    share: { cpu: number; memory: number; disk: number; network: number };
  }[];
  causes: {
    resource: Resource;
    level: 'busy' | 'congested';
    wait: number;
    guests: string[] | null;
    text: string;
  }[];
}

export const SPANS = ['90m', '24h', '7d', '30d'] as const;
export type Span = (typeof SPANS)[number];

export interface History {
  guest?: string;
  step: number;
  /** `heat` is the machine's temperature by device; an older agent kept none. */
  points: { at: string; values: Values; heat?: Record<string, number> }[];
}

export interface HardwareState {
  temperatures: {
    sensor: string;
    label: string;
    celsius: number;
    critical?: number;
    /** The disk the sensor measures (`nvme0`, `sda`), else the driver; an older agent does not say. */
    device?: string;
  }[];
  disks: {
    name: string;
    model: string;
    serial: string;
    transport: string;
    size: number;
    rotational: boolean;
    smart: {
      passed: boolean | null;
      temperature?: number;
      power_on_hours?: number;
      percent_used?: number;
      media_errors?: number;
      reallocated_sectors?: number;
      pending_sectors?: number;
      /** Percent of an NVMe's spare blocks left, and the level below which it counts itself
       * failing. */
      available_spare?: number;
      available_spare_threshold?: number;
      /** Whether the disk runs self-tests; an older agent does not say. */
      can_self_test?: boolean;
      self_test_minutes?: { short?: number; long?: number };
      /** The running self-test or the newest in the disk's log. */
      self_test?: SelfTest;
      error?: string;
    };
    /** The counts above zero the agent followed; an older agent does not say. */
    error_counts?: ErrorCount[];
  }[];
  pools?: PoolState[];
  batteries: { name: string; status: string; capacity: number; health?: number; cycles?: number }[];
  errors: string[];
}

/** A scrub or a resilver, the last ZFS keeps of a pool; `issued` of `to_examine` is its progress,
 * absent on an older agent. */
export interface PoolScan {
  state: 'scanning' | 'finished' | 'canceled';
  started_at: string | null;
  ended_at: string | null;
  examined: number;
  to_examine: number;
  issued?: number;
  errors: number;
}

/** A disk or partition of a pool, `disk` the whole disk's name in the hardware, absent while it
 * is missing. */
export interface PoolDevice {
  name: string;
  guid: string;
  state: string;
  class: string;
  vdev: string;
  disk?: string;
  read_errors: number;
  write_errors: number;
  checksum_errors: number;
  replacing?: boolean;
}

export interface PoolState {
  name: string;
  state: string;
  read_errors: number;
  write_errors: number;
  checksum_errors: number;
  scrub: PoolScan | null;
  /** Absent on an agent older than the replacing of disks. */
  resilver?: PoolScan | null;
  scrub_every: '' | ScrubEvery;
  /** The disks that carry it, by name; an older agent does not say. */
  disks?: string[];
  /** Absent on an agent older than the replacing of disks. */
  devices?: PoolDevice[];
}

export interface SelfTest {
  /** Absent while an ATA disk runs a test the agent did not start, which it does not name. */
  kind?: 'short' | 'long' | 'other';
  state: 'running' | 'passed' | 'failed' | 'aborted' | 'interrupted';
  progress?: number;
  /** The disk's hours of operation when it ended. */
  power_on_hours?: number;
  text: string;
}

/** A disk's error count as the agent followed it: `rising_since` and `rose_from` while the disk
 * is critical for a rise. */
export interface ErrorCount {
  count: 'media_errors' | 'reallocated_sectors' | 'pending_sectors';
  value: number;
  since: string;
  rose_at?: string;
  rising_since?: string;
  rose_from?: number;
}

export const diskSelfTestPath = (disk: string) => `/v1/disks/${encodeURIComponent(disk)}/selftest`;

export const SCRUB_EVERY = ['monthly', 'quarterly'] as const;
export type ScrubEvery = (typeof SCRUB_EVERY)[number];

export interface Alert {
  id: string;
  kind: string;
  subject: string;
  severity: 'warning' | 'critical';
  text: string;
  raised_at: string;
  cleared_at?: string;
}

export interface Pool {
  name: string;
  /** The name people read instead; absent while none is chosen or the agent is older. */
  title?: string;
  health: string;
  size: number;
  allocated: number;
  free: number;
  capacity: number;
  fragmentation: number;
  /** When the pool's trend reaches its reserve, null while it does not grow or the agent has too
   * few days of it; absent on an agent older than the trend. */
  full_at?: string | null;
}

/** A pool's use, a point a day. */
export interface PoolHistory {
  name: string;
  points: { at: string; allocated: number; size: number }[];
}

export interface Task {
  id: string;
  action: string;
  target: string;
  by: string;
  via: 'page' | 'socket' | 'schedule' | 'system' | 'ponistra';
  started_at: string;
  finished_at: string | null;
  status: 'running' | 'ok' | 'error';
  error?: string;
}

export interface SnapshotFile {
  name: string;
  type: 'file' | 'dir' | 'link' | 'other';
  size: number;
  mode: string;
  uid: number;
  gid: number;
  modified_at: string;
  target?: string;
}

export interface NetworkAddress {
  mode: 'dhcp' | 'static' | 'none';
  address?: string;
  gateway?: string;
  dns?: string[];
}

export interface NetworkConfig {
  /** The MAC address of the wired port the machine uses; empty for every wired port. */
  uplink: string;
  bridge: boolean;
  address: NetworkAddress;
  vlans: { id: number; bridge: boolean; address: NetworkAddress }[] | null;
  guest_ports: string[] | null;
}

export interface NetworkLink {
  name: string;
  title?: string;
  kind: 'port' | 'bridge' | 'vlan';
  mac: string;
  carrier: boolean;
  addresses: string[] | null;
}

export interface NetworkState {
  config: NetworkConfig;
  links: NetworkLink[] | null;
  /** A change on trial, undone at `deadline` unless confirmed; `reach` is the machine's address
   * after it, when the change moves it. */
  pending?: { deadline: string; previous: NetworkConfig; reach?: string };
}

export const RULE_ACTIONS = ['allow', 'drop', 'reject'] as const;
export type RuleAction = (typeof RULE_ACTIONS)[number];
export const PROTOCOLS = ['', 'tcp', 'udp', 'icmp4', 'icmp6'] as const;
export type Protocol = (typeof PROTOCOLS)[number];

export interface Rule {
  action: RuleAction;
  protocol?: Protocol;
  source?: string;
  destination?: string;
  port?: string;
  description?: string;
}

export interface Firewall {
  ingress_default: RuleAction;
  egress_default: RuleAction;
  ingress: Rule[] | null;
  egress: Rule[] | null;
  /** A macvlan or physical NIC carries no firewall; `reason` says why. */
  nics: { name: string; network: string; attached: boolean; reason?: string }[] | null;
}

export type LinkState = 'not-enrolled' | 'connecting' | 'connected' | 'offline' | 'revoked';

export interface PonistraLink {
  state: LinkState;
  url?: string;
  id?: string;
  enrolled_at?: string;
  since?: string;
  error?: string;
  /** `machine` while the disk's recovery key is still on the machine, `ponistra` once Ponistra
   * holds it. */
  recovery_key?: 'machine' | 'ponistra' | '';
  backup_password?: 'machine' | 'ponistra' | '';
}

export type ConsoleType = 'vga' | 'console';

export interface ConsoleTicket {
  id: string;
  guest: string;
  type: ConsoleType;
  path: string;
  expires_at: string;
}

export type GuestAction = 'start' | 'stop' | 'restart';

/** A guest's name is a hostname label: letters, digits and dashes, at most 63, not a number. */
export const GUEST_NAME = /^(?!\d+$)[A-Za-z0-9-]{1,63}$/;

/** A guest the agent is still making: from a recipe, its setup, or an import. */
export const UNDERWAY = ['Creating', 'Setting up', 'Importing'];

export const underway = (guest: Guest) => UNDERWAY.includes(guest.status);

export function guestClass(guest: Guest): GuestClass | undefined {
  return CLASSES.find((each) => guest.profiles?.includes(each));
}

/** The group chosen for the guest, else its recipe's, or for a guest no recipe of the catalogue made (an import, a restore) the
 * group its owner or class points to. */
export function guestGroup(guest: Guest, recipes: Recipe[]): RecipeGroup {
  if (guest.group) return guest.group;
  const recipe = recipes.find((each) => each.id === guest.recipe);
  if (recipe) return recipe.group;
  if (guest.owner) return OWNED;
  return guestClass(guest) === 'build' ? 'build' : 'services';
}

/** A guest whose console and files open only for its owner, who is someone else. */
export const foreign = (guest: Guest, account: string) =>
  !!guest.owner && !!account && guest.owner !== account;

export interface CopyState {
  ok_at: string;
  tried_at: string;
  error?: string;
  snapshot?: string;
  bytes: number;
  added: number;
}

export interface Keep {
  hourly: number;
  daily: number;
  weekly: number;
  monthly: number;
}

export const KEEPS = ['hourly', 'daily', 'weekly', 'monthly'] as const;

/** A disk of the machine that backups may go to, by its filesystem. */
export interface BackupDisk {
  uuid: string;
  label: string;
  fstype: string;
  size: number;
  model: string;
}

/** A ZFS dataset of the machine's data. */
export interface Dataset {
  name: string;
  title?: string;
  type: 'filesystem' | 'volume';
  used: number;
  /** Holds Incus' guests, which the backup rule copies one by one. */
  guests?: boolean;
  mountpoint?: string;
  available: number;
  /** Where it is replicated, with the last run; `ok_at` is the last good one's. */
  replication: {
    target: string;
    last: { at: string; ok_at?: string; error?: string } | null;
  } | null;
}

export interface BackupDataset {
  name: string;
  exclude?: string[];
  interval?: string;
}

export interface BackupRule {
  repository: string;
  at: string;
  keep: Keep;
  datasets: BackupDataset[] | null;
  /** The names of the backend's variables, never their values. */
  env: string[] | null;
  cacert_sha256?: string;
  rclone_remotes?: string[];
  /** How often each guest's newest copy is restore-tested, `1d`…`60d` or `never`; an agent
   * before the restore test leaves it out. */
  test?: string;
}

/** A restore test of a guest's copy: restored into a hidden guest, started, then deleted. */
export interface RestoreTest {
  at: string;
  copy: string;
  ok: boolean;
  restored: boolean;
  started: boolean;
  /** A VM's proof: its Incus agent answered, or it only kept running. */
  confirmed_by?: 'running' | 'agent';
  seconds: number;
  error?: string;
}

/** How often a guest's copy is restore-tested: days, or never. */
export const BACKUP_TEST = /^(?:never|(?:[1-9]|[1-5]\d|60)d)$/;

export interface Coverage {
  guest: string;
  kind: string;
  class?: string;
  snapshots: string;
  snapshots_exception: boolean;
  backup: string;
  backup_exception: boolean;
  last?: CopyState;
  next_at?: string;
  waiting?: string;
  test?: RestoreTest;
  test_next_at?: string;
}

export interface DatasetCoverage extends BackupDataset {
  last?: CopyState;
  next_at: string;
}

export interface BackupStatus {
  rule: BackupRule | null;
  ssh_public_key: string;
  running: boolean;
  run?: { started_at: string; finished_at?: string; error?: string };
  checked_at?: string;
  guests: Coverage[] | null;
  datasets: DatasetCoverage[] | null;
}

/** One copy in the repository, of a guest or of a dataset, this machine's or another's. */
export interface Copy {
  id: string;
  time: string;
  host: string;
  guest?: string;
  dataset?: string;
  kind: string;
  run: string;
  parts: string[] | null;
  bytes: number;
}

/** How often a guest is copied: hours, nightly windows in days, or never. */
export const BACKUP_EVERY = /^(?:never|(?:[1-9]|1\d|2[0-3])h|(?:[1-9]|[1-5]\d|60)d)$/;

export const STARTS = ['auto', 'manual'] as const;
export type Start = (typeof STARTS)[number];
/** Whether the guest comes back from a copy that ran by itself once its machine is settled; an
 * agent before the setting gives no `return`, and an empty one is `auto`. */
export type Return = Start | '';

export interface StandbyNic {
  network?: string;
  vlan?: number;
  port?: string;
}

/** A guest's standby here: where its copy is kept and how the last pass went. `copy` is the copy
 * on the target as last seen, absent while the target has not answered. */
export interface Standby {
  guest: string;
  target: string;
  interval: string;
  networks?: Record<string, StandbyNic>;
  on_start?: string;
  start: Start;
  return?: Return;
  last_ok?: string;
  last_try?: string;
  took?: string;
  error?: string;
  copy?: 'none' | 'stopped' | 'runs' | 'ran';
  stopped?: string;
  held?: string;
}

/** A copy of another machine's guest, kept here. */
export interface StandbyCopy {
  guest: string;
  source: string;
  at: string;
  start: Start;
  return?: Return;
  running: boolean;
  /** It ran here since it last came from its source, so deleting it loses what it wrote; an
   * agent older than the field leaves it out and deletes such a copy without asking. */
  ran?: boolean;
  started_at?: string;
  start_error?: string;
  source_answers?: boolean;
  source_heard?: string;
  held?: string;
  refused?: string;
}

export interface Target {
  name: string;
  addresses: string[];
  joined_at: string;
}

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

export const useHealth = () =>
  useMachineQuery<Health>('/v1/machine/health', {
    refetchInterval: (query) => (query.state.data?.state === 'checking' ? WATCH : MINUTE),
  });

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

/** The site's model the machine runs on (`GET /v1/site`); `model` is null before Ponistra sent
 * one. While a model of a site not `routed_elsewhere` stands, the machine's network is the site's
 * and `PUT /v1/network` is refused. */
export interface SiteState {
  model: {
    revision: number;
    site: { name: string; routed_elsewhere?: boolean };
  } | null;
}

export const useSiteState = (enabled = true) =>
  useMachineQuery<SiteState>('/v1/site', { enabled, retry: false });

/** A wired port's losses of carrier over the days kept (`GET /v1/network/carrier`); `hours` only
 * those with a loss or seconds without carrier, oldest first, and `last.back` absent while the
 * carrier is still out. */
export interface CarrierPort {
  port: string;
  mac: string;
  losses: number;
  down_seconds: number;
  last: { at: string; back?: string };
  hours: { at: string; losses: number; down_seconds: number }[];
}

export interface CarrierHistory {
  kept_days: number;
  since: string;
  ports: CarrierPort[];
}

export const useCarrier = (enabled = true) =>
  useMachineQuery<CarrierHistory>('/v1/network/carrier', {
    enabled,
    retry: false,
    refetchInterval: MINUTE,
  });

/** A router's side of its pair, which holds the house's addresses while it is `active`. */
export interface PairState {
  /** `peer` empty: the machine is alone, the one router of its site. */
  config?: { peer?: string[] | null };
  role: 'off' | 'standby' | 'active' | 'fenced';
  since?: string;
  reason: string;
  lan: boolean;
  wan: boolean;
  /** Another machine that answers for the pair's token. */
  token_holder?: string;
  /** On the active side of two: the peer just said it stands ready to take over. An agent older
   * than the word leaves it out. */
  peer_ready?: boolean;
  /** Why it is not, in the agent's English. */
  peer_reason?: string;
  addresses: { address: string; held: boolean; elsewhere?: string; error?: string }[] | null;
  errors: string[] | null;
}

/** Watched closely while an order to take the addresses is still asking the peer. */
export const usePair = (watching: boolean) =>
  useMachineQuery<PairState>('/v1/pair', { refetchInterval: watching ? WATCH : MINUTE });

/** Why the agent would not restart the machine now: `busy` is never passed, `pair` and `copy`
 * only by force. `text` is the agent's own sentence. */
export interface RestartReason {
  kind: 'busy' | 'pair' | 'copy';
  text: string;
}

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
  useMachineQuery<Firewall>(`${guestPath(name)}/firewall`);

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

/** The machine's image is older than what was asked of it. */
export const unsupported = (error: Error | null) =>
  error instanceof MachineError && (error.status === 404 || error.status === 405);

export const useSnapshots = (name: string) =>
  useMachineQuery<Snapshot[]>(`/v1/guests/${encodeURIComponent(name)}/snapshots`);

export const useAgent = () => useMachineQuery<{ status: string; version: string }>('/v1/health');

/** 503 until the agent has two samples: the page says it is still gathering. */
export const usePressure = () =>
  useMachineQuery<PressureNow>('/v1/pressure', { refetchInterval: MINUTE });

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

/** When the machine shuts down on battery: seconds and percent, `after` 0 for never. */
export interface UpsRule {
  runtime: number;
  charge: number;
  after: number;
  off_delay: number;
  on_delay: number;
}

export interface UpsDevice {
  id: string;
  vendor: string;
  product: string;
  serial?: string;
  on_battery: boolean;
  charging: boolean;
  charge?: number;
  runtime?: number;
  load?: number;
  low: boolean;
  replace_battery: boolean;
  overload: boolean;
  can_cycle: boolean;
  read_at: string;
}

export type UpsGuestState = 'stopping' | 'stopped' | 'failed' | 'starting' | 'started' | 'left';

export interface UpsShutdown {
  started_at: string;
  reason: string;
  guests: { name: string; state: UpsGuestState; error?: string }[];
  cycle?: { off_delay: number; on_delay: number; set_at: string; error?: string };
  powered_off_at?: string;
  returned_at?: string;
}

export interface UpsState {
  power: 'mains' | 'battery' | 'none';
  since?: string;
  cycle: boolean;
  cycle_reason?: string;
  firmware: string;
  devices: UpsDevice[];
  rule: UpsRule;
  shutdown?: UpsShutdown;
  errors: Record<string, string>;
}

export const useUps = () =>
  useMachineQuery<UpsState>('/v1/ups', {
    retry: (count, error) => !unsupported(error) && count < 3,
    refetchInterval: (query) => (query.state.data?.power === 'battery' ? WATCH : MINUTE),
  });

export const useAlerts = () => useMachineQuery<Alert[]>('/v1/alerts', { refetchInterval: MINUTE });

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

/** One record of a journal, the machine's or a guest's; `priority` 0 (emerg) to 7 (debug). */
export interface JournalEntry {
  at: string;
  priority: number;
  unit?: string;
  identifier?: string;
  pid?: number;
  boot: string;
  message: string;
}

/** A page of a journal, newest first; `before` asks for the older page under the same filter. */
export interface JournalPage {
  entries: JournalEntry[];
  before?: string;
}

/** The journal's query: empty fields are left out, times are RFC 3339. */
export interface JournalFilter {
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
