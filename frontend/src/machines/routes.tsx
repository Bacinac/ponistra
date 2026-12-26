import { Suspense } from 'react';
import type { RouteObject } from 'react-router';
import type { MessageKey } from '../i18n/hr';
import { lazily } from '../lazily';
import { BaseOnly, OnBase } from './BaseOnly';
import { Guest } from './Guest';
import { Guests } from './Guests';
import { Journal } from './Journal';
import { Backups, CopyFiles } from './Backups';
import { Network } from './Network';
import { Overview } from './Overview';
import { Pressure } from './Pressure';
import { SnapshotFiles } from './SnapshotFiles';
import { Storage } from './Storage';
import { System } from './System';

const Console = lazily(() => import('./Console'), 'Console');

/** The pages of one machine, in the order its menu shows them; `base` ones exist only on the
 * hypervisor, as the desktop has no Incus. Its load opens from the charts of Overview. */
export const MACHINE_PAGES: { path: string; label: MessageKey; base?: boolean }[] = [
  { path: '', label: 'machine.page.overview' },
  { path: 'guests', label: 'machine.page.guests', base: true },
  { path: 'storage', label: 'machine.page.storage' },
  { path: 'backups', label: 'machine.backup', base: true },
  { path: 'network', label: 'machine.page.network', base: true },
  { path: 'system', label: 'machine.page.system' },
  { path: 'journal', label: 'machine.journal' },
];

/** The routes under a machine's root: `/` on its own page, the machine's place in Computers. */
export const MACHINE_ROUTES: RouteObject[] = [
  { index: true, element: <Overview /> },
  { path: 'pressure', element: <Pressure /> },
  {
    path: 'guests',
    element: (
      <BaseOnly>
        <Guests />
      </BaseOnly>
    ),
  },
  {
    path: 'guests/:name',
    element: (
      <BaseOnly>
        <Guest />
      </BaseOnly>
    ),
  },
  {
    path: 'guests/:name/console',
    element: (
      <BaseOnly>
        <Suspense>
          <Console />
        </Suspense>
      </BaseOnly>
    ),
  },
  {
    path: 'guests/:name/snapshots/:snapshot',
    element: (
      <BaseOnly>
        <SnapshotFiles />
      </BaseOnly>
    ),
  },
  {
    path: 'guests/:name/copies/:copy',
    element: (
      <BaseOnly>
        <CopyFiles />
      </BaseOnly>
    ),
  },
  { path: 'storage', element: <OnBase>{(base) => <Storage base={base} />}</OnBase> },
  {
    path: 'backups',
    element: (
      <BaseOnly>
        <Backups />
      </BaseOnly>
    ),
  },
  {
    path: 'backups/copies/:copy',
    element: (
      <BaseOnly>
        <CopyFiles />
      </BaseOnly>
    ),
  },
  {
    path: 'network',
    element: (
      <BaseOnly>
        <Network />
      </BaseOnly>
    ),
  },
  { path: 'system', element: <System /> },
  { path: 'journal', element: <OnBase>{(base) => <Journal base={base} />}</OnBase> },
];
