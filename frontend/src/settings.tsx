import { X } from 'lucide-react';
import { Suspense, type ReactNode } from 'react';
import { Navigate, NavLink, useParams } from 'react-router';
import { useSession } from './auth';
import { Frame, Loading } from './frame';
import { useWide } from './split';
import { useI18n } from './i18n';
import { sideRow } from './styles';
import { IconLink } from './controls';
import { SectionLabel } from './headed';
import { ACCOUNT, INSTALLATION, useOwnedPages, type Entry } from './settingsPages';

const PAGES = ACCOUNT.flatMap(({ entries }) => entries);

function Group({ heading, entries }: { heading: string; entries: Entry[] }) {
  const { t } = useI18n();
  return (
    <section className="flex flex-col gap-0.5">
      <div className="px-3">
        <SectionLabel>{heading}</SectionLabel>
      </div>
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
      side={wide ? <div className="ponistra-settings">{side}</div> : undefined}
      actions={actions}
      primary={primary}
      more={more}
    >
      {!wide && (
        <IconLink label={t('frame.close')} to={home} className="mb-2">
          <X size={16} aria-hidden />
        </IconLink>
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
      <div className="ponistra-settings-body flex w-full max-w-3xl flex-col gap-5">
        <Suspense fallback={<Loading />}>
          <Body />
        </Suspense>
      </div>
    </SettingsFrame>
  );
}
