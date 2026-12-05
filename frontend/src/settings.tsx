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
  Network,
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
  X,
  type LucideIcon,
  Plane,
  PlugZap,
  Receipt,
} from 'lucide-react';
import { Suspense, useCallback, type ComponentType, type ReactNode } from 'react';
import { Link, Navigate, NavLink, useParams } from 'react-router';
import { useSession } from './auth';
import { Frame, Loading, useWide } from './frame';
import { AwaySettings } from './away';
import { useI18n } from './i18n';
import { lazily } from './lazily';
import type { MessageKey } from './i18n/hr';
import { iconButton, sideRow } from './styles';

const Agents = lazily(() => import('./agents'), 'Agents');
const AppPasswords = lazily(() => import('./appPasswords'), 'AppPasswords');
const Collections = lazily(() => import('./collections'), 'Collections');
const Consents = lazily(() => import('./consents'), 'Consents');
const Devices = lazily(() => import('./devices'), 'Devices');
const DriveSettings = lazily(() => import('./drive'), 'DriveSettings');
const EngineAccounts = lazily(() => import('./workspaceEngines'), 'EngineAccounts');
const LocationSettings = lazily(() => import('./locations'), 'LocationSettings');
const MailAccounts = lazily(() => import('./mail'), 'MailAccounts');
const MailSettings = lazily(() => import('./mail'), 'MailSettings');
const Notifications = lazily(() => import('./notifications'), 'Notifications');
const Authenticator = lazily(() => import('./authenticator'), 'Authenticator');
const Passkeys = lazily(() => import('./passkeys'), 'Passkeys');
const PasswordForm = lazily(() => import('./auth'), 'PasswordForm');
const SignInChoice = lazily(() => import('./auth'), 'SignInChoice');
const ReadingLanguages = lazily(() => import('./translation'), 'ReadingLanguages');

interface Entry {
  to: string;
  icon: LucideIcon;
  title: MessageKey;
  /** Only for the owner of a workspace. */
  workspace?: true;
}

function SignIn() {
  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <SignInChoice />
      <Passkeys />
      <Authenticator headed />
      <PasswordForm />
    </div>
  );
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
      {
        to: '/settings/locations',
        icon: Network,
        title: 'locations.settings',
        body: LocationSettings,
      },
    ],
  },
];

const PAGES = ACCOUNT.flatMap(({ entries }) => entries);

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

function Group({ heading, entries }: { heading: string; entries: Entry[] }) {
  const { t } = useI18n();
  return (
    <section className="flex flex-col gap-0.5">
      <h2 className="px-2 text-xs font-semibold text-muted uppercase">{heading}</h2>
      {entries.map(({ to, icon: Icon, title }) => (
        <NavLink key={to} to={to} className={sideRow}>
          <Icon size={16} aria-hidden className="shrink-0" />
          <span className="truncate">{t(title)}</span>
        </NavLink>
      ))}
    </section>
  );
}

function Side() {
  const { t } = useI18n();
  const owned = useOwnedPages();
  return (
    <nav aria-label={t('settings.title')} className="flex flex-col gap-4">
      {ACCOUNT.map(({ heading, entries }) => (
        <Group key={heading} heading={t(heading)} entries={owned(entries)} />
      ))}
    </nav>
  );
}

function AdminSide() {
  const { t } = useI18n();
  return (
    <nav aria-label={t('admin.title')} className="flex flex-col gap-0.5">
      {INSTALLATION.map(({ to, icon: Icon, title }) => (
        <NavLink key={to} to={to} className={sideRow}>
          <Icon size={16} aria-hidden className="shrink-0" />
          <span className="truncate">{t(title)}</span>
        </NavLink>
      ))}
    </nav>
  );
}

interface FrameProps {
  title: string;
  actions?: ReactNode;
  primary?: ReactNode;
  more?: ReactNode;
  children: ReactNode;
}

/** On a phone the list of pages is a page of its own, which each closes back to. */
function PagesFrame({
  home,
  side,
  title,
  actions,
  primary,
  more,
  children,
}: FrameProps & { home: string; side: ReactNode }) {
  const { t } = useI18n();
  const wide = useWide();
  return (
    <Frame
      title={title}
      folders={false}
      side={wide ? side : undefined}
      actions={actions}
      primary={primary}
      more={more}
    >
      {!wide && (
        <Link to={home} aria-label={t('frame.close')} className={`${iconButton} mb-2 inline-flex`}>
          <X size={16} aria-hidden />
        </Link>
      )}
      {children}
    </Frame>
  );
}

export function SettingsFrame(props: FrameProps) {
  return <PagesFrame home="/settings" side={<Side />} {...props} />;
}

/** The frame of every page of the installation's administration. */
export function AdminFrame(props: FrameProps) {
  return <PagesFrame home="/admin" side={<AdminSide />} {...props} />;
}

export function AdminPage() {
  const { t } = useI18n();
  const wide = useWide();
  const admin = useSession().data?.user?.is_admin;
  if (!admin) return <Navigate to="/settings" replace />;
  if (wide) return <Navigate to={INSTALLATION[0].to} replace />;
  return (
    <Frame title={t('admin.title')} folders={false}>
      <AdminSide />
    </Frame>
  );
}

export function SettingsPage() {
  const { t } = useI18n();
  const wide = useWide();
  const section = useParams().section;
  const page = useOwnedPages()(PAGES).find((each) => each.to === `/settings/${section}`);
  if (!section && !wide)
    return (
      <Frame title={t('settings.title')} folders={false}>
        <Side />
      </Frame>
    );
  if (!page) return <Navigate to={PAGES[0].to} replace />;
  const Body = page.body;
  return (
    <SettingsFrame title={t(page.title)}>
      <div className="flex w-full max-w-3xl flex-col gap-4">
        <Suspense fallback={<Loading />}>
          <Body />
        </Suspense>
      </div>
    </SettingsFrame>
  );
}
