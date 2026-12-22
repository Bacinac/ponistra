import { useMutation, useQuery } from '@tanstack/react-query';
import { getFreshJson, postJson } from '../api';

export interface ObservedDevice {
  name: string;
  mac: string;
  address: string;
  source: 'guest' | 'neighbour' | 'host' | 'device' | 'service';
}

export interface Inventory {
  ethernet?: { name: string; pci: string; mac: string; lan: boolean; unused: boolean }[];
  version: number;
  hostname: string;
  network: {
    address: string;
    gateway: string;
    dns: string[];
    mac: string;
    dynamic: boolean;
  };
  disks: { model: string; serial: string; size: number }[];
  guests: string[];
  guest_details?: { id: string; kind: 'lxc' | 'qemu'; name: string; mounts: string[] }[];
  mounts?: string[];
  ssh_key?: string[];
  serial_devices: string[];
  datasets: string[];
  vlans: number[];
  neighbours?: ObservedDevice[];
  tpm: boolean;
}

export function inventory(info: Inventory): Inventory {
  const { network, disks } = info;
  const text = (value: unknown) => typeof value === 'string' && !/[\r\n]/.test(value);
  if (
    info.version !== 1 ||
    ![info.hostname, network.address, network.gateway, network.mac].every(text) ||
    typeof network.dynamic !== 'boolean' ||
    typeof info.tpm !== 'boolean' ||
    (info.ethernet !== undefined &&
      (!Array.isArray(info.ethernet) ||
        !info.ethernet.every(
          (p) =>
            p &&
            [p.name, p.pci, p.mac].every(text) &&
            typeof p.lan === 'boolean' &&
            typeof p.unused === 'boolean',
        ))) ||
    (info.neighbours !== undefined &&
      (!Array.isArray(info.neighbours) ||
        !info.neighbours.every((row) =>
          [row.name, row.address, row.mac, row.source].every(text),
        ))) ||
    ![
      network.dns,
      info.guests,
      info.serial_devices,
      info.datasets,
      info.mounts ?? [],
      info.ssh_key ?? [],
    ].every((list) => Array.isArray(list) && list.every(text)) ||
    (info.guest_details !== undefined &&
      (!Array.isArray(info.guest_details) ||
        !info.guest_details.every(
          (g) =>
            text(g.id) &&
            text(g.name) &&
            ['lxc', 'qemu'].includes(g.kind) &&
            Array.isArray(g.mounts) &&
            g.mounts.every(text),
        ))) ||
    info.ssh_key?.some((key) => !/^(?:ssh-|ecdsa-|sk-)[\w@.-]+ [A-Za-z0-9+/]+=*$/.test(key)) ||
    !Array.isArray(info.vlans) ||
    !info.vlans.every((id) => Number.isInteger(id) && id >= 1 && id <= 4094) ||
    !Array.isArray(disks) ||
    !disks.length ||
    !disks.every(
      (d) =>
        text(d.model) &&
        text(d.serial) &&
        d.serial.trim() &&
        Number.isSafeInteger(d.size) &&
        d.size >= 64_000_000_000,
    ) ||
    new Set(disks.map((d) => d.serial.trim())).size !== disks.length
  )
    throw Error();
  return info;
}

const probe = '/api/computers/install/probe';
export const useProbe = () =>
  useMutation({
    mutationFn: () => postJson<{ id: string; script: string; expires_at: string }>(probe),
    gcTime: 0,
  });

export const useInventory = (id: string) =>
  useQuery({
    queryKey: ['installation-inventory', id],
    queryFn: () =>
      getFreshJson<{ inventory: Inventory | null }>(probe + '/' + encodeURIComponent(id)),
    refetchInterval: (query) => (query.state.data?.inventory || query.state.error ? false : 2500),
    retry: false,
    gcTime: 0,
  });

export const useRemoteInstaller = () =>
  useMutation({
    mutationFn: (conf: string) =>
      postJson<{ script: string }>('/api/computers/install/remote', { conf }),
    gcTime: 0,
  });
