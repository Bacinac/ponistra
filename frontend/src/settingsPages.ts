import {
  Archive,
  AtSign,
  Bell,
  Bot,
  CalendarOff,
  DoorOpen,
  Globe,
  MonitorCog,
  HardDrive,
  HeartPulse,
  KeySquare,
  Languages,
  LogIn,
  Mail,
  MailX,
  MonitorSmartphone,
  ScrollText,
  Sparkles,
  Users,
  type LucideIcon,
  Plane,
  PlugZap,
  Receipt,
} from 'lucide-react';
import { useCallback, type ComponentType } from 'react';
import { useSession } from './auth';
import { AwaySettings } from './away';
import type { MessageKey } from './i18n/hr';
import { lazily } from './lazily';
import { SignIn } from './settingsSignIn';

const Agents = lazily(() => import('./agents'), 'Agents');
const AppPasswords = lazily(() => import('./appPasswords'), 'AppPasswords');
const Collections = lazily(() => import('./collections'), 'Collections');
const Consents = lazily(() => import('./consents'), 'Consents');
const Devices = lazily(() => import('./devices'), 'Devices');
const DriveSettings = lazily(() => import('./drive'), 'DriveSettings');
const EngineAccounts = lazily(() => import('./workspaceEngines'), 'EngineAccounts');
const MailAccounts = lazily(() => import('./mail'), 'MailAccounts');
const MailSettings = lazily(() => import('./mail'), 'MailSettings');
const Notifications = lazily(() => import('./notifications'), 'Notifications');
const ReadingLanguages = lazily(() => import('./translationSettings'), 'ReadingLanguages');

export interface Entry {
  to: string;
  icon: LucideIcon;
  title: MessageKey;
  /** Only for the owner of a workspace. */
  workspace?: true;
}

export const ACCOUNT: {
  heading: MessageKey;
  entries: (Entry & { body: ComponentType })[];
}[] = [
  {
    heading: 'settings.account',
    entries: [
      { to: '/settings/sign-in', icon: LogIn, title: 'settings.signIn', body: SignIn },
      { to: '/settings/devices', icon: MonitorSmartphone, title: 'devices.mine', body: Devices },
      {
        to: '/settings/app-passwords',
        icon: KeySquare,
        title: 'appPasswords.title',
        body: AppPasswords,
      },
      {
        to: '/settings/notifications',
        icon: Bell,
        title: 'notifications.title',
        body: Notifications,
      },
    ],
  },
  {
    heading: 'settings.mail',
    entries: [
      { to: '/settings/mail-accounts', icon: AtSign, title: 'mail.accounts', body: MailAccounts },
      { to: '/settings/senders', icon: MailX, title: 'mail.senders', body: MailSettings },
      { to: '/settings/away', icon: Plane, title: 'away.title', body: AwaySettings },
      { to: '/settings/collections', icon: Receipt, title: 'collections.title', body: Collections },
    ],
  },
  {
    heading: 'settings.ai',
    entries: [
      { to: '/settings/agents', icon: Bot, title: 'agents.title', body: Agents },
      {
        to: '/settings/engines',
        icon: PlugZap,
        title: 'settings.engines',
        body: EngineAccounts,
        workspace: true,
      },
      { to: '/settings/ai', icon: Sparkles, title: 'consents.title', body: Consents },
      {
        to: '/settings/translation',
        icon: Languages,
        title: 'translation.title',
        body: ReadingLanguages,
      },
    ],
  },
  {
    heading: 'settings.documents',
    entries: [
      { to: '/settings/google', icon: HardDrive, title: 'drive.title', body: DriveSettings },
    ],
  },
];

/** The pages of Settings the user has: a workspace's only for its owner. */
export function useOwnedPages() {
  const owner = Boolean(useSession().data?.user?.workspace);
  return useCallback(
    <T extends Entry>(entries: T[]) => entries.filter((entry) => owner || !entry.workspace),
    [owner],
  );
}

export const INSTALLATION: Entry[] = [
  { to: '/users', icon: Users, title: 'users.title' },
  { to: '/resources', icon: DoorOpen, title: 'resources.title' },
  { to: '/workdays', icon: CalendarOff, title: 'workdays.title' },
  { to: '/network', icon: Globe, title: 'network.title' },
  { to: '/computers', icon: MonitorCog, title: 'computers.title' },
  { to: '/providers', icon: Mail, title: 'providers.title' },
  { to: '/applications', icon: LogIn, title: 'identity.title' },
  { to: '/ai', icon: Sparkles, title: 'ai.title' },
  { to: '/retention', icon: Archive, title: 'retention.title' },
  { to: '/journal', icon: ScrollText, title: 'journal.title' },
  { to: '/health', icon: HeartPulse, title: 'health.title' },
];
