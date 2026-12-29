import { createContext } from 'react';
import type { AlertKind } from './contract';
import type { Ignoring } from './slots';

/** The page of a machine a fault is settled on, under the machine's root, by what the alert is
 * about, with the tab of a guest's page as `?tab=`; one the machine's pages have no place for stays
 * on its overview. An agent older than `kind` sends none. */
export function placeOf({ kind, subject }: { kind?: AlertKind; subject?: string }): string {
  switch (kind) {
    case 'guest':
    case 'guest-memory':
      return subject ? `guests/${encodeURIComponent(subject)}` : 'guests';
    case 'guest-updates':
      return subject ? `guests/${encodeURIComponent(subject)}?tab=details` : 'guests';
    case 'guest-snapshots':
      return subject ? `guests/${encodeURIComponent(subject)}?tab=storage` : 'guests';
    case 'standby':
    case 'backup-test':
      return subject ? `guests/${encodeURIComponent(subject)}?tab=backup` : 'guests';
    case 'backup':
    case 'backup-repository':
      return 'backups';
    case 'disk':
    case 'pool':
    case 'pool-space':
    case 'pool-export':
    case 'pool-sync':
    case 'pool-filling':
    case 'scrub':
    case 'filesystem':
    case 'replication':
      return 'storage';
    case 'restart':
    case 'update':
    case 'ups':
      return 'system';
    case 'pressure':
      return 'pressure';
    case 'network':
    case 'carrier':
      return 'network';
    default:
      return '';
  }
}

/** Whether a raised alert is one its managers ignore: as long as it says what it said then. */
export const ignoredIn = (ignoring: Ignoring | undefined, alert: { id: string; text: string }) =>
  ignoring?.ignored[alert.id] === alert.text;

/** The machine's root and the page open under it, which the routes of a machine give; outside
 * them none is open, so a fault leads to its page from anywhere. */
export const Place = createContext<{ base: string; at?: string }>({ base: '', at: '' });
