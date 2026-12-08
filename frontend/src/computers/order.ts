import type { HostLine } from '../containers/data';
import type { Server } from '../watches/data';
import type { Computer, Listed } from './data';
import { workstation } from './taskbar';

/** The rows as the person put them, those not yet placed after them by name. */
function inOrder<T>(
  order: string[],
  rows: readonly T[],
  idOf: (row: T) => string,
  nameOf: (row: T) => string,
): T[] {
  const places = new Map(order.map((id, at) => [id, at]));
  const placeOf = (row: T) => places.get(idOf(row)) ?? order.length;
  return [...rows].sort(
    (a, b) =>
      placeOf(a) - placeOf(b) ||
      nameOf(a).localeCompare(nameOf(b), undefined, { numeric: true, sensitivity: 'base' }),
  );
}

export type Machine = { id: string; name: string; group: 'servers' | 'workstations' } & (
  { computer: Computer; server?: undefined } | { server: Server; computer?: undefined }
);

/** The servers, with Ponistra OS or without it, then the workstations. */
export function machinesOf(listed: Listed, servers: readonly Server[] = []): Machine[] {
  const machines: Machine[] = [
    ...listed.computers.map((computer) => ({
      id: computer.id,
      name: computer.title,
      group: workstation(computer) ? ('workstations' as const) : ('servers' as const),
      computer,
    })),
    ...servers.map((server) => ({
      id: `server-${server.id}`,
      name: server.name,
      group: 'servers' as const,
      server,
    })),
  ];
  return inOrder(
    listed.order,
    machines,
    (each) => each.id,
    (each) => each.name,
  ).sort((a, b) => a.group.localeCompare(b.group));
}

export const hostsOf = (listed: Listed, hosts: readonly HostLine[] = []) =>
  inOrder(
    listed.order,
    hosts,
    (host) => host.host,
    (host) => host.name,
  );
