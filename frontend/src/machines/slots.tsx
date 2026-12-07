import { createContext, useContext, type ReactNode } from 'react';
import type { Guest } from './api';

/** What only Ponistra knows of a machine, drawn in places its pages leave for it; the machine's
 * own page, whose bundle holds none of the application, leaves them empty. */
export interface Slots {
  /** In a guest's row: how many containers it has. */
  guestCount?: (guest: Guest) => ReactNode;
  /** The first tab of a guest's page; nothing for a guest without containers. */
  guestContainers?: (guest: Guest) => ReactNode;
  /** On Overview. */
  failedContainers?: ReactNode;
  /** At the end of System. */
  system?: ReactNode;
}

export const MachineSlots = createContext<Slots>({});

export const useSlots = () => useContext(MachineSlots);
