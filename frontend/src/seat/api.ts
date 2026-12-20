import type { Deployment, ImageJob } from '../machines/api';

export type Cause =
  'ok' | 'not-configured' | 'no-link' | 'no-address' | 'no-dns' | 'portal' | 'unreachable';

export interface Interface {
  name: string;
  wireless: boolean;
  carrier: boolean;
  addresses: string[] | null;
}

export interface Status {
  cause: Cause;
  ponistra?: string;
  portal_url?: string;
  detail?: string;
  interfaces: Interface[] | null;
  checked_at: string;
}

export interface WifiNetwork {
  id: string;
  name: string;
  security: 'open' | 'psk' | '8021x' | 'wep';
  signal: number;
  connected: boolean;
  known: boolean;
}

export interface WifiDevice {
  name: string;
  powered: boolean;
  state: string;
  scanning: boolean;
  connected?: string;
  networks: WifiNetwork[] | null;
}

export interface BluetoothAdapter {
  id: string;
  address: string;
  powered: boolean;
  discovering: boolean;
}

export interface BluetoothDevice {
  adapter: string;
  id: string;
  address: string;
  name: string;
  icon?: string;
  paired: boolean;
  trusted: boolean;
  connected: boolean;
  rssi?: number;
  passkey?: string;
}

export interface BluetoothState {
  adapters: BluetoothAdapter[] | null;
  devices: BluetoothDevice[] | null;
}

export interface InputSettings {
  mouse_speed: number;
  mouse_natural: boolean;
  left_handed: boolean;
  has_touchpad: boolean;
  pad_speed: number;
  pad_natural: boolean;
  tap: boolean;
  pause_typing: boolean;
  repeat_rate: number;
  repeat_delay: number;
}

export type WindowLayout = 'halves' | 'thirds' | 'quarters' | 'corners';

export type WindowAction =
  | 'switch'
  | 'switchBack'
  | 'close'
  | 'maximize'
  | 'restore'
  | 'snapLeft'
  | 'snapRight'
  | 'region'
  | 'app'
  | 'desktopLeft'
  | 'desktopRight'
  | 'moveLeft'
  | 'moveRight'
  | 'search'
  | 'lock';

export interface WindowSettings {
  layout: WindowLayout;
  desktops: number;
  layouts: {
    name: WindowLayout;
    regions: { x: number; y: number; width: number; height: number }[];
  }[];
  shortcuts: { action: WindowAction; keys: string[]; through?: string }[];
}

export interface Locale {
  language: string;
  keyboard: string;
  on_screen_keyboard: 'auto' | 'off';
  languages: string[] | null;
  keyboards: string[] | null;
}

export interface Mode {
  width: number;
  height: number;
  refresh: number;
  preferred: boolean;
}

export type Rotation = 0 | 90 | 180 | 270;

export interface Output {
  name: string;
  description: string;
  make: string;
  model: string;
  serial: string;
  internal: boolean;
  enabled: boolean;
  width: number;
  height: number;
  refresh: number;
  x: number;
  y: number;
  scale: number;
  rotation: Rotation;
  modes: Mode[] | null;
}

export interface Display {
  outputs: Output[] | null;
  auto_rotate: 'auto' | 'off';
  pending: { expires_at: string } | null;
}

export interface AudioDevice {
  id: number;
  name: string;
  description: string;
  default: boolean;
  volume: number;
  muted: boolean;
}

export interface Audio {
  outputs: AudioDevice[] | null;
  inputs: AudioDevice[] | null;
}

export type Lid = 'suspend' | 'lock' | 'ignore';

export interface Power {
  lock_after: number;
  sleep_after: number;
  lid: Lid;
  has_lid: boolean;
  charge_types: string[] | null;
  charge_type: string;
  charge_start: number | null;
  charge_end: number | null;
  keyboard_light: number;
  keyboard_light_max: number;
}

export interface Updates {
  channel: string;
  booted: Deployment | null;
  staged: Deployment | null;
  available: Deployment | null;
  job: ImageJob | null;
}

export interface FirmwareDevice {
  id: string;
  name: string;
  vendor: string;
  version: string;
  update: { version: string; summary: string; size: number } | null;
  problem: string;
  pending: boolean;
  disk_key: boolean;
}

export interface FirmwareJob {
  action: 'check' | 'update';
  device?: string;
  started_at: string;
  finished_at: string | null;
  error?: string;
}

export interface Firmware {
  devices: FirmwareDevice[];
  job: FirmwareJob | null;
}

export interface Printer {
  name: string;
  info: string;
  location: string;
  make_and_model: string;
  uri: string;
  default: boolean;
  state: 'idle' | 'printing' | 'stopped';
  reason: string;
  accepting: boolean;
}

export interface Printers {
  printers: Printer[] | null;
}

export interface DiscoveredPrinter {
  uri: string;
  info: string;
  make_and_model: string;
  location: string;
}

export interface Places {
  home: string;
  downloads: string;
  user: string;
  remote: boolean;
}

/** Who sits at the screen: `local` before the machine joined a Ponistra, nobody signed in there. */
export interface SeatPerson {
  account: string;
  name: string;
  profile: string;
  home: string;
  downloads: string;
}

export interface PersonState {
  mode: 'ponistra' | 'local';
  person: SeatPerson | null;
  guest?: boolean;
}

/** An answer of the seat's agent other than success: its status and the reason it wrote, and
 * whether a right password still waits for its second factor. */
export class SeatError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
    readonly secondFactor = false,
  ) {
    super(reason || `HTTP ${status}`);
  }
}

async function answered(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`/v1/seat/${path}`, { credentials: 'same-origin', ...init });
  if (response.ok) return response;
  const body = await response.json().catch(() => null);
  throw new SeatError(
    response.status,
    typeof body?.error === 'string' ? body.error : '',
    body?.second_factor === true,
  );
}

export async function read<T>(path: string): Promise<T> {
  return (await answered(path, { cache: 'no-store' })).json();
}

export async function act(path: string, body: object, method = 'POST'): Promise<void> {
  await answered(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/** How often the screen reads the agent again: the network's status is at most 3 s old. */
export const EVERY = 3000;
