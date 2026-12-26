import type { AddressMode } from './api';
import type { GuestResources, GuestResourcesChange, NetworkAddress } from './contract';

/** A guest's resources as its form holds them: cores as typed, memory in GB. */
export interface ResourceDraft {
  cores: string;
  set: string;
  guarantee: string;
  cap: string;
  limit: string;
  reserve: string;
  hotplug: string;
}

// The agent takes memory in steps of half a GB.
const STEP = 5e8;
const bytes = (gigabytes: string) => Math.round((Number(gigabytes) * 1e9) / STEP) * STEP;
const gigabytes = (bytes: number | undefined) =>
  bytes === undefined ? '' : String(Math.round(bytes / 1e7) / 100);

/** None where the machine's agent is older than the model and gives no resources. */
export function draftOf(
  resources:
    | {
        cpu: Partial<GuestResources['cpu']> & { cores: number };
        memory: Partial<GuestResources['memory']> & { limit: number };
      }
    | undefined,
): ResourceDraft | null {
  if (!resources) return null;
  const { cpu, memory } = resources;
  return {
    cores: String(cpu.cores),
    set: cpu.set ?? '',
    guarantee: cpu.guarantee === undefined ? '' : String(cpu.guarantee),
    cap: cpu.cap === undefined ? '' : String(cpu.cap),
    limit: gigabytes(memory.limit),
    reserve: gigabytes(memory.guarantee),
    hotplug: gigabytes(memory.hotplug),
  };
}

/** What changed between the draft held and the one now, as the agent takes it; none when
 * nothing did. Giving cores alone unpins a pinned guest. */
export function changeOf(
  held: ResourceDraft | null,
  now: ResourceDraft | null,
): GuestResourcesChange | null {
  if (!held || !now) return null;
  const cpu: NonNullable<GuestResourcesChange['cpu']> = {};
  if (now.set !== held.set) {
    if (now.set) cpu.set = now.set;
    else cpu.cores = Number(now.cores);
  } else if (!now.set && now.cores !== held.cores) cpu.cores = Number(now.cores);
  if (now.guarantee !== held.guarantee) cpu.guarantee = Number(now.guarantee);
  if (now.cap !== held.cap) cpu.cap = now.cap === '' ? 0 : Number(now.cap);
  const memory: NonNullable<GuestResourcesChange['memory']> = {};
  if (now.limit !== held.limit) memory.limit = bytes(now.limit);
  if (now.reserve !== held.reserve) memory.guarantee = bytes(now.reserve);
  if (now.hotplug !== held.hotplug) memory.hotplug = bytes(now.hotplug);
  const change: GuestResourcesChange = {
    ...(Object.keys(cpu).length > 0 && { cpu }),
    ...(Object.keys(memory).length > 0 && { memory }),
  };
  return Object.keys(change).length > 0 ? change : null;
}

export interface AddressDraft {
  mode: AddressMode;
  address: string;
  gateway: string;
  dns: string;
}

export const drafted = (address: NetworkAddress): AddressDraft => ({
  mode: address.mode as AddressMode,
  address: address.address ?? '',
  gateway: address.gateway ?? '',
  dns: (address.dns ?? []).join(', '),
});
