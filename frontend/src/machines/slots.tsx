import { createContext, useContext, type ReactNode } from 'react';
import type { Guest } from './api';

/** Signing in to a cloud drive for the machine's backups, which takes Ponistra's client. */
export interface CloudDrives {
  /** The drives one can sign in to: `onedrive`, `gdrive`. */
  ready: string[];
  signed: { drive: string; account: string } | null;
  /** Why the sign-in one came back from did not succeed. */
  refused: string;
  /** Leaves for the provider's page, which leads back to the rule's form. */
  signIn: (drive: string) => Promise<void>;
  /** Sets the rule with the drive signed in to. */
  save: <T>(rule: object) => Promise<T>;
}

/** What only Ponistra knows of a machine, drawn in places its pages leave for it; the machine's
 * own page, whose bundle holds none of the application, leaves them empty. */
export interface Slots {
  /** In a guest's row: how many containers it has. */
  guestCount?: (guest: Guest) => ReactNode;
  /** The first tab of a guest's page; nothing for a guest without containers. */
  guestContainers?: (guest: Guest) => ReactNode;
  /** On Overview. */
  failedContainers?: ReactNode;
  /** In the question before the server restarts. */
  restart?: ReactNode;
  /** On System: who manages the machine and the keys Ponistra keeps. */
  access?: ReactNode;
  /** At the end of System. */
  removal?: ReactNode;
  cloud?: CloudDrives;
}

export const MachineSlots = createContext<Slots>({});

export const useSlots = () => useContext(MachineSlots);
