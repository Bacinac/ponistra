import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import { useNavigate } from 'react-router';
import {
  ApiError,
  deleteJson,
  getFreshJson,
  getJson,
  patchJson,
  postJson,
  putJson,
  uploadThrough,
} from '../api';
import type { StandbyProblem } from '../health';
import { isMessageKey } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { MachineError, type MachineApi, type Offered } from '../machines/api';
import { CONTRACT, type AlertKind, type Target } from '../machines/contract';
import type { Carrier, CloudDrives } from '../machines/slots';
import { errorMessage } from '../tree';

export type Severity = 'info' | 'warning' | 'critical';

export interface Alert {
  id: string;
  /** What the alert is about, by which its page is found; an older agent names neither. */
  kind?: AlertKind;
  subject?: string;
  severity: Severity;
  text: string;
  said?: { hr: string; en: string } | null;
  raised_at: string;
  cleared_at?: string | null;
}

export type AppKind = 'ponistra-path' | 'guest' | 'url' | 'player';

export interface App {
  id: string;
  name: string;
  kind: AppKind;
  target: string;
}

export interface Facts {
  machine?: { os?: { variant?: string }; title?: string };
  image?: { role?: string; channel?: string; booted?: { version?: string } | null };
}

export interface Computer {
  id: string;
  /** Its hostname. */
  name: string;
  /** What people read: the name given to it, else its hostname with a capital. */
  title: string;
  connected: boolean;
  connected_at: string | null;
  seen_at: string | null;
  agent: string;
  facts: Facts;
  alerts: Alert[];
  /** What each alert its managers ignore said when it was ignored, by its id. */
  ignored: Record<string, string>;
  enrolled_at: string;
  left_at: string | null;
  recovery_key_at: string | null;
  /** The LUKS UUID of the root the key opens, empty for a key handed over without it. */
  recovery_key_disk: string;
  /** The title of the machine's later record, once it was installed anew on another disk. */
  replaced_by: string | null;
  backup_password_at: string | null;
  taskbar: App[] | null;
}

export function workstation(computer: Computer) {
  return computer.facts.machine?.os?.variant === 'desktop';
}

export interface Code {
  id: number;
  hint: string;
  made_at: string;
  expires_at: string;
}

export interface Listed {
  computers: Computer[];
  orphaned: Computer[];
  codes: Code[];
  can_add: boolean;
  taskbar: App[];
  /** The servers, workstations and Docker hosts the person put in their own order, by id. */
  order: string[];
}

export interface Cause {
  resource: string;
  level: 'busy' | 'congested';
  text: string;
}

/** The guest copies of one computer: its own guests' on another machine (`last` the stalest, null
 * while one was never made) and other machines' kept here. */
export interface Copies {
  standby: number;
  last: string | null;
  kept: number;
  away: { guest: string; target: string }[];
  leads: string[];
  held: { guest: string; why: string }[];
}

/** One linked computer at a glance, null for each part it did not say: shares in percent, the
 * network in bytes per second, the courses over the last 90 minutes. */
export interface Summary {
  causes: Cause[] | null;
  cpu: number | null;
  /** In bytes. */
  memory: { used: number; total: number } | null;
  network: number | null;
  /** The fullest disk, `used` and `size` in bytes. */
  disk: { name: string; used: number; size: number; share: number; full: boolean } | null;
  /** `down`: those that should run and do not. */
  guests: { running: number; total: number; down: number } | null;
  backup: { set: boolean; last: string | null; failed: number } | null;
  copies: Copies | null;
  /** Why Ponistra, run on this server, would go down with it; empty while its standby takes over. */
  alone: StandbyProblem | '' | null;
}

export interface Sent {
  unsent: string[];
}

export interface Person {
  id: number;
  name: string;
  email: string;
}

export type Secret = 'recovery_key' | 'backup_password';

export interface Opening {
  secret: Secret;
  by: Person | null;
  at: string;
  address: string | null;
}

export interface Detail extends Computer {
  managers: Person[];
  persons: Person[];
  openings: Opening[];
  /** Whether its managers are not told when it goes off its link, and of which guests not. */
  quiet: boolean;
  quiet_guests: string[];
}

/** What a server watches (AL4), and whether its image does: `targets` are as the server has them. */
export interface ServerWatch {
  telegram: boolean;
  ponistra: boolean;
  /** Whether Ponistra has an address another machine can check. */
  reachable: boolean;
  computers: { id: string; name: string; address: string; on: boolean }[];
  state: 'ok' | 'unsupported' | 'offline' | 'failed';
  targets: { name: string; url: string; checked_at?: string; down_since?: string }[];
  error: string;
}

/** What a server is to watch, each other server by its id with its address. */
export interface Watches {
  ponistra: boolean;
  computers: Record<string, string>;
}

export interface Answers {
  language: 'hr' | 'en';
  keyboard: '' | 'us' | 'hr';
  role: '' | 'server' | 'workstation';
  hostname: string;
  network: string;
  wifi: string;
  wifi_password: string;
  ssh_key: string[];
  password: string;
  erase: boolean;
  beside?: boolean;
  serial?: string;
  data_gb?: number;
}

export interface Made extends Code {
  code: string;
  conf: string;
}

interface Stick {
  url: string;
  size: number;
  sha256: string;
}

interface Sticks {
  version: string;
  network: Stick;
  full: Stick;
}

const LIST = ['computers'] as const;

const AppClient = createContext<QueryClient | null>(null);
/** The app's client, given to a computer's page, which keeps the machine's answers in a client of
 * its own: the list and the detail stay in the app's. */
export const AppClientProvider = AppClient.Provider;

function useClient(): QueryClient {
  const own = useQueryClient();
  return useContext(AppClient) ?? own;
}

export function useComputers(enabled = true) {
  return useQuery(
    { queryKey: LIST, queryFn: () => getJson<Listed>('/api/computers'), enabled },
    useClient(),
  );
}

export function useComputer(id: string) {
  return useQuery(
    { queryKey: [...LIST, id], queryFn: () => getFreshJson<Detail>(`/api/computers/${id}`) },
    useClient(),
  );
}

/** The computer's guests that carry the pair, with their roles. Under `health`, whose changes the
 * pair's role moves with, so a handover shows without a reload. */
export function useCarriers(id: string, enabled: boolean) {
  return useQuery(
    {
      queryKey: ['health', 'installations', id],
      queryFn: () => getFreshJson<Carrier[]>(`/api/computers/${id}/installations`),
      enabled,
      retry: false,
    },
    useClient(),
  );
}

/** Whether Infrastructure has something to show the person. */
export function useHasComputers(enabled = true): boolean {
  const listed = useComputers(enabled).data;
  return Boolean(listed && (listed.computers.length || listed.can_add));
}

/** The agent's samples change by the minute and announce nothing, so the page asks each minute. */
export function useSummary(enabled: boolean) {
  return useQuery(
    {
      queryKey: [...LIST, 'summary'],
      queryFn: () => getFreshJson<Record<string, Summary>>('/api/computers/summary'),
      enabled,
      refetchInterval: 60_000,
    },
    useClient(),
  );
}

export function useSticks(enabled: boolean) {
  return useQuery(
    {
      queryKey: [...LIST, 'sticks'],
      queryFn: () => getFreshJson<Sticks>('/api/computers/sticks'),
      enabled,
      staleTime: 10 * 60_000,
    },
    useClient(),
  );
}

function useChanged<A, R>(change: (given: A) => Promise<R>) {
  const client = useClient();
  return useMutation(
    { mutationFn: change, onSuccess: () => client.invalidateQueries({ queryKey: LIST }) },
    client,
  );
}

/** The computer's name for people, which the machine itself keeps; an empty one takes it away. */
export const useTitled = (id: string, t: (key: MessageKey) => string) =>
  useChanged((title: string) => computerApi(id, t).send('PUT', '/v1/machine/title', { title }));

export const useInstall = () =>
  useChanged((answers: Answers) => postJson<Made>('/api/computers/install', answers));

export const useCodeDeleted = () =>
  useChanged((id: number) => deleteJson(`/api/computers/codes/${id}`));

/** Removing a computer drops it from the list and leaves its page before anything is asked
 * again: a refresh would otherwise ask for the computer just removed, whose refusal replaces the
 * page and drops the dialog that removed it, and the list would open it again as its first. */
export function useRemoved() {
  const client = useClient();
  const navigate = useNavigate();
  return useMutation(
    {
      mutationFn: (id: string) => deleteJson(`/api/computers/${id}`),
      onSuccess: (_, id) => {
        client.setQueryData<Listed>(
          LIST,
          (listed) =>
            listed && { ...listed, computers: listed.computers.filter((each) => each.id !== id) },
        );
        void navigate('/computers', { replace: true });
        client.removeQueries({ queryKey: [...LIST, id], exact: true });
        return client.invalidateQueries({
          queryKey: LIST,
          predicate: (query) => query.queryKey[1] !== id,
        });
      },
    },
    client,
  );
}

export const useTakenOver = () =>
  useChanged((id: string) => postJson<void>(`/api/computers/${id}/take`));

/** The people a computer lists: its managers, or those who sign in at a workstation's screen. */
export type People = 'managers' | 'persons';

export const usePersonAdded = (id: string, people: People) =>
  useChanged((user: number) => postJson<void>(`/api/computers/${id}/${people}`, { user }));

export const usePersonRemoved = (id: string, people: People) =>
  useChanged((user: number) => deleteJson(`/api/computers/${id}/${people}/${user}`));

export const useOfficeTaskbar = () =>
  useChanged((apps: App[]) => putJson<Sent>('/api/computers/taskbar', { apps }));

/** Puts rows of the left column in a new order, shown at once. */
export function useOrdered() {
  const client = useClient();
  return useMutation(
    {
      mutationFn: (ids: string[]) => putJson<void>('/api/computers/order', { ids }),
      onMutate: async (ids) => {
        await client.cancelQueries({ queryKey: LIST, exact: true });
        client.setQueryData<Listed>(
          LIST,
          (listed) =>
            listed && {
              ...listed,
              order: [...ids, ...listed.order.filter((id) => !ids.includes(id))],
            },
        );
      },
      onSettled: () => client.invalidateQueries({ queryKey: LIST, exact: true }),
    },
    client,
  );
}

export const useWorkstation = (id: string) =>
  useChanged((change: { taskbar: App[] | null }) =>
    patchJson<Sent>(`/api/computers/${id}`, change),
  );

export const useQuiet = (id: string) =>
  useChanged((change: { quiet?: boolean; quiet_guests?: string[]; ignored?: string[] }) =>
    patchJson<void>(`/api/computers/${id}`, change),
  );

/** How the targets answer changes by the minute and announces nothing, so the page asks. */
export function useServerWatch(id: string) {
  return useQuery(
    {
      queryKey: [...LIST, id, 'watch'],
      queryFn: () => getFreshJson<ServerWatch>(`/api/computers/${id}/watch`),
      refetchInterval: 60_000,
    },
    useClient(),
  );
}

export function useServerWatchSaved(id: string) {
  const client = useClient();
  const queryKey = [...LIST, id, 'watch'];
  return useMutation(
    {
      mutationFn: (given: Watches) => putJson<ServerWatch>(`/api/computers/${id}/watch`, given),
      onSuccess: async (watch) => {
        await client.cancelQueries({ queryKey });
        client.setQueryData(queryKey, watch);
      },
    },
    client,
  );
}

export const useSecretOpened = (id: string) =>
  useChanged((secret: Secret) =>
    postJson<{ value: string; at: string }>(
      `/api/computers/${id}/secrets/${secret.replace('_', '-')}`,
    ),
  );

export interface SiteMachine {
  computer: string;
  priority: number;
}

export interface SitePort {
  computer: string;
  mac: string;
  role: 'wan' | 'trunk' | 'access' | 'direct' | 'guest';
  vlan?: number;
  mode?: 'dhcp' | 'static';
  address?: string;
  gateway?: string;
  dns?: string[];
}

export interface SiteSegment {
  name: string;
  vlan: number;
  subnet: string;
  gateway: string;
  /** Each machine's own address on the segment, by the computer's id. */
  addresses: Record<string, string>;
  trust: 'all' | 'internet';
  dhcp: { from: string; to: string; lease_time: number; dns: string[]; ntp: string[] } | null;
}

export interface SiteDevice {
  title?: string;
  name: string;
  mac: string;
  segment: string;
  address: string;
  everywhere: boolean;
  /** Named after the guest at its address, read from the machines. */
  guest?: boolean;
  /** Its MAC, segment and address are those written into a guest, changed on the guest's page. */
  from_guest?: boolean;
}

export interface SiteRecord {
  name: string;
  address: string;
}

export interface SiteService {
  name: string;
  kind: 'web' | 'ssh' | 'tcp';
  /** An address, or the name of a device with a fixed one. */
  target: string;
  port: number;
  scheme: '' | 'http' | 'https';
  reach: 'home' | 'outside' | 'both';
  no_chunk: boolean;
  /** A second target on the same port, taken only while `target` fails `health`; absent on older publications. */
  standby?: string;
  health?: string;
}

export interface SiteForward {
  protocol: 'tcp' | 'udp';
  port: string;
  target: string;
  target_port?: number;
}

export interface SiteFloating {
  address: string;
  segment: string;
  role: 'ingress' | 'app' | 'token';
}

export interface SiteWitness {
  address: string;
  segment: string;
}

/** The site's Cloudflare tunnel: its secret is only sent, never read back (`secret` says it is kept). */
export interface SiteTunnel {
  account_tag: string;
  tunnel_id: string;
  tunnel_secret?: string;
  secret?: boolean;
}

/** A site's network (N2) as one document. */
export interface SiteDoc {
  name: string;
  domain: string;
  zone: string;
  /** The contact of the certificates' account. */
  email: string;
  tunnel: SiteTunnel | null;
  ipv6: boolean;
  /** Another router runs the network: the machines only publish the services. */
  routed_elsewhere: boolean;
  machines: SiteMachine[];
  ports: SitePort[];
  segments: SiteSegment[];
  devices: SiteDevice[];
  names: SiteRecord[];
  blocked: string[];
  services: SiteService[];
  forwards: SiteForward[];
  floating: SiteFloating[];
  witnesses: SiteWitness[];
}

/** A site's link to the system its maker manages switches and access points with. */
export interface SiteConnector {
  id: number;
  vendor: 'unifi';
  address: string;
  /** The secret's last four characters. */
  hint: string;
  version: string;
  error: string;
  /** The secret kept cannot be opened any more and must be given again. */
  lost: boolean;
  can: string[];
}

export interface Site extends SiteDoc {
  id: number;
  revision: number;
  changed_at: string;
  connectors: SiteConnector[];
  /** Names reached from outside that Cloudflare did not point at the tunnel after the last change: `elsewhere` where they point somewhere else. */
  unpointed: { name: string; error: string }[];
  /** The revision each of its machines holds, 0 before any, and what it refused the newest with. */
  delivered: { computer: string; revision: number; error: string }[];
  /** The last test of its internet, speeds in bytes per second. */
  speed: SiteSpeed | null;
  daily: boolean;
  measurements: {
    down: number;
    up: number;
    history: Pick<SiteSpeed, 'down' | 'up' | 'at'>[];
  } | null;
}

export interface SiteSpeed {
  servers: string[];
  computer: string;
  at: string;
  down: number;
  up: number;
  latency: number;
  error: string;
}

/** The traffic the active router's WAN carries now, in bytes per second, and the routers whose
 * Ponistra OS is too old to tell it. */
interface SiteInternet {
  rate: { parallel: boolean; computer: string; down: number; up: number; at: string } | null;
  outdated: string[];
}

/** When what a site publishes ends: its zone's registration (`error` says why its end is not known)
 * and each certificate its machines hold, at the earliest end among them, with the names it
 * serves; the web names a machine holds no certificate for, the machines not read and those
 * whose Ponistra OS does not tell what serves each name. */
export interface SiteExpiry {
  domain: {
    name: string;
    expires: string | null;
    registrar: string;
    error: '' | 'no_rdap' | 'not_found' | 'no_expiry' | 'unreached';
  } | null;
  certificates: { name: string; expires: string; computers: string[]; serves: string[] }[];
  missing: { name: string; computers: string[] }[];
  unread: string[];
  outdated: string[];
}

export interface Sites {
  sites: Site[];
  computers: { id: string; name: string }[];
}

interface SiteSent {
  site: Site;
}

/** A node of a site's map: what it is, its addresses, and how it fares by its faults. */
export interface SiteMapNode {
  id: string;
  kind:
    | 'internet'
    | 'upstream'
    | 'machine'
    | 'segment'
    | 'unplaced'
    | 'offline'
    | 'guest'
    | 'device'
    | 'stranger'
    | 'switch'
    | 'ap';
  name: string;
  /** `unknown`: a device with a fixed address, which no lease tells of. */
  state: 'ok' | 'warning' | 'critical' | 'off' | 'unseen' | 'unknown';
  addresses?: string[];
  url?: string;
  /** A machine: whether it routes, its side of the pair and the floating addresses it holds. */
  router?: boolean;
  role?: string;
  /** A router's address on the WAN. */
  wan?: string;
  floating?: string[];
  vlan?: number;
  subnet?: string;
  /** A guest's containers running now, null while Docker in it is not watched. */
  containers?: number | null;
  mac?: string;
  segment?: string;
  /** A device or stranger: when a machine's kernel last confirmed it as a neighbour. */
  seen?: string;
  /** A switch's or access point's model. */
  model?: string;
  /** The segment of what hangs on a switch or access point, or stands on its machine. */
  network?: string;
  /** A switch or access point that is also one of the site's devices. */
  known?: boolean;
  /** The switch or access point it hangs on: its port, or the Wi-Fi and the signal in dBm. */
  via?: { name: string; port?: number | null; ssid?: string; signal?: number | null } | null;
  /** A switch or access point read through a connector: that connector, what its system can do
      and the device's ports. */
  connector?: number;
  can?: string[];
  ports?: EquipmentPort[];
}

export interface EquipmentPort {
  idx: number;
  name: string;
  up: boolean;
  /** Mb/s. */
  speed: number;
  /** Watts drawn where the port powers what is on it. */
  poe: number | null;
  errors: number;
  enabled: boolean;
  /** Whether the port's power is on, null where it powers nothing. */
  power: boolean | null;
  /** The VLAN untagged on it, 0 the site's own, null where the system does not say. */
  vlan: number | null;
  /** Whether the site's own equipment hangs by this port, which is then not cut from here. */
  carries: boolean;
}

type EquipmentAct = { mac: string } & (
  | { action: 'restart' }
  | { action: 'name'; name: string }
  | { action: 'cycle'; port: number }
  | { action: 'power' | 'enabled'; port: number; on: boolean }
  | { action: 'vlan'; port: number; vlan: number }
);

export interface SiteMapEdge {
  id: string;
  source: string;
  target: string;
}

export type SiteMapView = 'physical' | 'logical';

export interface SiteMap {
  /** Logical where the site's equipment is not read, whichever was asked. */
  view: SiteMapView;
  nodes: SiteMapNode[];
  edges: SiteMapEdge[];
  connectors: { id: number; address: string; error: string }[];
  /** The machines whose Ponistra OS is too old to tell their neighbours. */
  outdated: string[];
}

/** The site's network as the backend draws it; leases and neighbours change unannounced, so it is
    read again. */
export function useSiteMap(id: number, view: SiteMapView) {
  return useQuery(
    {
      queryKey: ['network', 'map', id, view],
      queryFn: () => getFreshJson<SiteMap>(`/api/network/sites/${id}/map?view=${view}`),
      refetchInterval: 30_000,
    },
    useClient(),
  );
}

const SITES = ['network', 'sites'];

/** The WAN's traffic, read again while the page shows it. */
export function useSiteInternet(id: number, testing: boolean) {
  return useQuery(
    {
      queryKey: ['network', 'internet', id],
      queryFn: () => getFreshJson<SiteInternet>(`/api/network/sites/${id}/internet`),
      refetchInterval: testing ? 1_000 : 2_000,
    },
    useClient(),
  );
}

export function useSiteExpiry(id: number) {
  return useQuery(
    {
      queryKey: ['network', 'expiry', id],
      queryFn: () => getFreshJson<SiteExpiry>(`/api/network/sites/${id}/expiry`),
    },
    useClient(),
  );
}

export function useSiteDaily(id: number) {
  const client = useClient();
  return useMutation(
    {
      mutationFn: (daily: boolean) =>
        patchJson<void>(`/api/network/sites/${id}/internet`, { daily }),
      onSuccess: () => client.invalidateQueries({ queryKey: SITES }),
    },
    client,
  );
}

/** A test of the site's internet; its result reaches the site as a change. */
export function useSiteTested(id: number) {
  const client = useClient();
  return useMutation(
    {
      mutationFn: () => postJson<{ speed: SiteSpeed }>(`/api/network/sites/${id}/internet`),
      onSuccess: () => client.invalidateQueries({ queryKey: SITES }),
    },
    client,
  );
}

export function useSites() {
  return useQuery(
    { queryKey: SITES, queryFn: () => getFreshJson<Sites>('/api/network/sites') },
    useClient(),
  );
}

export function useSiteSaved(id: number | undefined) {
  const client = useClient();
  return useMutation(
    {
      mutationFn: (doc: SiteDoc) =>
        id === undefined
          ? postJson<SiteSent>('/api/network/sites', doc)
          : putJson<SiteSent>(`/api/network/sites/${id}`, doc),
      onSuccess: () =>
        Promise.all([
          client.invalidateQueries({ queryKey: SITES }),
          client.invalidateQueries({ queryKey: ['network', 'map'] }),
        ]),
    },
    client,
  );
}

interface ConnectorGiven {
  vendor: SiteConnector['vendor'];
  address: string;
  secret: string;
  site: string;
}

export function useConnectorSaved(site: number, id: number | undefined) {
  const client = useClient();
  return useMutation(
    {
      mutationFn: (given: ConnectorGiven) =>
        id === undefined
          ? postJson(`/api/network/sites/${site}/connectors`, given)
          : putJson(`/api/network/sites/${site}/connectors/${id}`, given),
      onSuccess: () => client.invalidateQueries({ queryKey: ['network'] }),
    },
    client,
  );
}

/** One action on a switch or access point, or on a port of it, through its system. */
export function useEquipmentActed(site: number, connector: number) {
  const client = useClient();
  return useMutation(
    {
      mutationFn: (act: EquipmentAct) =>
        postJson(`/api/network/sites/${site}/connectors/${connector}/act`, act),
      onSuccess: () => client.invalidateQueries({ queryKey: ['network', 'map'] }),
    },
    client,
  );
}

export function useConnectorRemoved(site: number) {
  const client = useClient();
  return useMutation(
    {
      mutationFn: (id: number) => deleteJson(`/api/network/sites/${site}/connectors/${id}`),
      onSuccess: () => client.invalidateQueries({ queryKey: ['network'] }),
    },
    client,
  );
}

export function useSiteRemoved() {
  const client = useClient();
  return useMutation(
    {
      mutationFn: (id: number) => deleteJson(`/api/network/sites/${id}`),
      onSuccess: () => client.invalidateQueries({ queryKey: SITES }),
    },
    client,
  );
}

/** The text of a refusal, in the module's own words where Ponistra's general ones would mislead,
 * as a name taken is a computer's here. */
export function refusalText(error: Error, t: (key: MessageKey) => string): string {
  if (error instanceof ApiError && error.code) {
    for (const key of [`sites.error.${error.code}`, `computers.error.${error.code}`]) {
      if (isMessageKey(key)) return t(key);
    }
  }
  return errorMessage(error, t);
}

export function equipmentRefusal(error: Error, t: (key: MessageKey) => string): string {
  const key =
    error instanceof ApiError && error.code?.startsWith('equipment_')
      ? `sites.equipment.error.${error.code.slice('equipment_'.length)}`
      : '';
  return isMessageKey(key) ? t(key) : refusalText(error, t);
}

/** Whether the card is of a switch or access point a system manages. */
export function managed(node: SiteMapNode): boolean {
  return (node.kind === 'switch' || node.kind === 'ap') && !!node.connector && !!node.mac;
}

function machineError(error: unknown, t: (key: MessageKey) => string): never {
  if (error instanceof ApiError) {
    const key = `computers.error.${error.code}`;
    throw new MachineError(
      error.status,
      isMessageKey(key) ? t(key) : (error.code ?? error.message),
    );
  }
  throw error;
}

/** The machine's API through Ponistra (C4.8), as the person signed in. A read is never answered
 * from what the device kept: a machine offline says so rather than show what it last was. */
export function computerApi(id: string, t: (key: MessageKey) => string): MachineApi {
  const base = `/api/computers/${id}/agent`;
  const methods = { POST: postJson, PUT: putJson } as const;
  const contract = { 'Agent-Contract': String(CONTRACT) };
  return {
    base,
    throughPonistra: true,
    get: <T>(path: string) =>
      getFreshJson<T>(`${base}${path}`, contract).catch((error) => machineError(error, t)),
    send: <T>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) =>
      (method === 'DELETE'
        ? (deleteJson(`${base}${path}`, body, contract) as Promise<T>)
        : methods[method]<T>(`${base}${path}`, body ?? {}, contract)
      ).catch((error) => machineError(error, t)),
    upload: async <T>(path: string, file: Blob, progress: (share: number) => void) => {
      try {
        const upload = await uploadThrough('/api/uploads', file, (sent) =>
          progress(file.size ? sent / file.size : 1),
        );
        return await postJson<T>(`/api/computers/${id}/upload${path}`, { upload });
      } catch (error) {
        return machineError(error, t);
      }
    },
    targets: {
      offered: () =>
        getFreshJson<Offered[]>(`/api/computers/${id}/targets`).catch((error) =>
          machineError(error, t),
        ),
      join: (computer: string) =>
        postJson<Target>(`/api/computers/${id}/targets`, { computer }).catch((error) =>
          machineError(error, t),
        ),
    },
  };
}

/** The cloud drives a machine's backups may go to (DT13), signed in to with Ponistra's client;
 * `refused` is the code a sign-in came back with. */
export function useCloud(
  id: string,
  enabled: boolean,
  refused: string | null,
  t: (key: MessageKey) => string,
): CloudDrives | undefined {
  const client = useClient();
  const path = `/api/computers/${id}/cloud`;
  const queryKey = [...LIST, id, 'cloud'];
  const { data } = useQuery(
    {
      queryKey,
      queryFn: () => getFreshJson<Pick<CloudDrives, 'ready' | 'signed'>>(path),
      enabled,
    },
    client,
  );
  return (
    data && {
      ...data,
      refused: refused ? refusalText(new ApiError(path, 409, refused), t) : '',
      signIn: async (drive) => {
        try {
          window.location.assign((await postJson<{ url: string }>(`${path}/${drive}`, {})).url);
        } catch (error) {
          throw new Error(refusalText(error as Error, t), { cause: error });
        }
      },
      save: async <T>(rule: object) => {
        try {
          return await putJson<T>(path, rule);
        } catch (error) {
          return machineError(error, t);
        } finally {
          void client.invalidateQueries({ queryKey });
        }
      },
    }
  );
}
