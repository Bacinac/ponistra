import {
  AppWindow,
  Bluetooth,
  FolderOpen,
  Keyboard,
  Monitor,
  Mouse,
  Network,
  Palette,
  PanelBottom,
  Power,
  Printer,
  RefreshCw,
  Volume2,
  type LucideIcon,
} from 'lucide-react';
import type { ComponentType } from 'react';
import type { MessageKey } from '../i18n/hr';
import { AppearancePage } from './appearance';
import { BluetoothPage } from './bluetooth';
import { DisplayPage } from './display';
import { FilesPage } from './files';
import { LanguagePage } from './language';
import { NetworkPage } from './network';
import { MousePage } from './input';
import { PowerPage } from './power';
import { PrintersPage } from './printers';
import { TaskbarPage } from './taskbar';
import { SoundPage } from './sound';
import { UpdatesPage } from './updates';
import { WindowsPage } from './windows';

/** The machine's settings in the order the side lists them, each at `/settings/<path>`: the
 * taskbar and the machine's notifications open a page by its address. */
export const SEAT_PAGES: {
  path: string;
  label: MessageKey;
  icon: LucideIcon;
  page: ComponentType;
}[] = [
  { path: 'network', label: 'seat.page.network', icon: Network, page: NetworkPage },
  { path: 'bluetooth', label: 'seat.page.bluetooth', icon: Bluetooth, page: BluetoothPage },
  { path: 'display', label: 'seat.page.display', icon: Monitor, page: DisplayPage },
  { path: 'appearance', label: 'seat.page.appearance', icon: Palette, page: AppearancePage },
  { path: 'taskbar', label: 'seat.page.taskbar', icon: PanelBottom, page: TaskbarPage },
  { path: 'windows', label: 'seat.page.windows', icon: AppWindow, page: WindowsPage },
  { path: 'sound', label: 'seat.page.sound', icon: Volume2, page: SoundPage },
  { path: 'power', label: 'seat.page.power', icon: Power, page: PowerPage },
  { path: 'keyboard', label: 'seat.page.keyboard', icon: Keyboard, page: LanguagePage },
  { path: 'mouse', label: 'seat.page.mouse', icon: Mouse, page: MousePage },
  { path: 'printers', label: 'seat.page.printers', icon: Printer, page: PrintersPage },
  { path: 'files', label: 'seat.page.files', icon: FolderOpen, page: FilesPage },
  { path: 'updates', label: 'seat.page.updates', icon: RefreshCw, page: UpdatesPage },
];
