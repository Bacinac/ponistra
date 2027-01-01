import { Component, type ErrorInfo, type ReactNode, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { unavailable } from './api';
import { useSession } from './auth';
import { Due, LoginForm, SetupForm } from './authForms';
import { forgetDoor, rememberedDoor } from './door';
import { Loading, Lobby, Shell } from './frame';
import { START } from './linksWindow';
import { BESIDE } from './workspace';
import { queriesTrail, reportCrash } from './crashes';
import { useFollowed } from './followed';
import { useI18n } from './i18n';
import { useThemeAt } from './theme';
import { lazily } from './lazily';
import { usePushBridge } from './push';
import { JobBar } from './JobBar';
import { Claim, LaunchesElsewhere, OpenedPage, OpenerLaunches, ToMain } from './launch';
import { isAlone, opener, useSignedOutLaunch } from './launchData';
import { recoverFromCrash, takeNewRelease } from './release';
import { Ringing } from './ringing';
import { errorMessage, nodeHref } from './tree';
import { VaultProvider } from './vault/provider';
import { Button, Status } from './controls';

const AiPage = lazily(() => import('./ai'), 'AiPage');
const ApplicationsPage = lazily(() => import('./identity'), 'ApplicationsPage');
const AuthorizePage = lazily(() => import('./identity'), 'AuthorizePage');
const CalendarPage = lazily(() => import('./calendar'), 'CalendarPage');
const ChatPage = lazily(() => import('./ChatPage'), 'ChatPage');
const SeatApprovalPage = lazily(() => import('./seatApproval'), 'SeatApprovalPage');
const ConnectPage = lazily(() => import('./phoneApp'), 'ConnectPage');
const ConsentPage = lazily(() => import('./agents'), 'ConsentPage');
const ContactsPage = lazily(() => import('./contacts'), 'ContactsPage');
const DevicePdfs = lazily(() => import('./pdf/Device'), 'DevicePdfs');
const DocumentPage = lazily(() => import('./DocumentPage'), 'DocumentPage');
const FilePage = lazily(() => import('./FilePage'), 'FilePage');
const FilesPage = lazily(() => import('./filesPage'), 'FilesPage');
const ComputersPage = lazily(() => import('./computers/page'), 'ComputersPage');
const GuestMeetingPage = lazily(() => import('./guest'), 'GuestMeetingPage');
const OutsidePage = lazily(() => import('./outside'), 'OutsidePage');
const VisitPage = lazily(() => import('./outside'), 'VisitPage');
const HealthPage = lazily(() => import('./health'), 'HealthPage');
const NetworkPage = lazily(() => import('./network'), 'NetworkPage');
const JournalPage = lazily(() => import('./journal'), 'JournalPage');
const HelpPage = lazily(() => import('./help'), 'HelpPage');
const LinksPage = lazily(() => import('./links'), 'LinksPage');
const MailPage = lazily(() => import('./mail'), 'MailPage');
const MeetingPage = lazily(() => import('./MeetingPage'), 'MeetingPage');
const NotesPage = lazily(() => import('./notes'), 'NotesPage');
const PresentPage = lazily(() => import('./PresentPage'), 'PresentPage');
const PrintPage = lazily(() => import('./PrintPage'), 'PrintPage');
const ProvidersPage = lazily(() => import('./providers'), 'ProvidersPage');
const ResourcesPage = lazily(() => import('./resources'), 'ResourcesPage');
const RetentionPage = lazily(() => import('./retention'), 'RetentionPage');
const SearchPage = lazily(() => import('./SearchPage'), 'SearchPage');
const SettingsPage = lazily(() => import('./settings'), 'SettingsPage');
const AdminPage = lazily(() => import('./settings'), 'AdminPage');
const WorkspacePage = lazily(() => import('./WorkspacePage'), 'WorkspacePage');
const WorkspaceBeside = lazily(() => import('./WorkspacePage'), 'WorkspaceBeside');
const SharingPage = lazily(() => import('./sharing'), 'SharingPage');
const SlidesPrintPage = lazily(() => import('./PrintPage'), 'SlidesPrintPage');
const TasksPage = lazily(() => import('./tasks'), 'TasksPage');
const TodayPage = lazily(() => import('./TodayPage'), 'TodayPage');
const TrashPage = lazily(() => import('./TrashPage'), 'TrashPage');
const UsersPage = lazily(() => import('./users'), 'UsersPage');
const VaultPage = lazily(() => import('./vault/page'), 'VaultPage');
const VersionPage = lazily(() => import('./versions'), 'VersionPage');
const WorkdaysPage = lazily(() => import('./workdays'), 'WorkdaysPage');

interface CrashProps {
  /** Where the user is; leaving it clears the error. */
  at: string;
  message: string;
  className: string;
  children: ReactNode;
}

class Crash extends Component<CrashProps, { error: Error | null; at: string }> {
  state = { error: null as Error | null, at: this.props.at };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  static getDerivedStateFromProps(props: CrashProps, state: { at: string }) {
    return props.at === state.at ? null : { error: null, at: props.at };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportCrash({
      path: this.props.at,
      message: error.message,
      stack: error.stack ?? '',
      components: info.componentStack ?? '',
      queries: queriesTrail(),
    });
    recoverFromCrash();
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div
        role="alert"
        className={`flex items-center justify-center bg-surface p-4 ${this.props.className}`}
      >
        <p className="text-danger">
          {this.props.message}: {this.state.error.message}
        </p>
      </div>
    );
  }
}

function PushBridge() {
  usePushBridge(useNavigate());
  return null;
}

function SignedOut({ setup }: { setup: boolean }) {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const { pdfs, closePdfs, opening, closeOpening } = useSignedOutLaunch();
  if (opening) {
    return (
      <Lobby>
        <div role="status" className="flex flex-col items-start gap-2 text-sm">
          {opening.files.map((file, index) => (
            <p key={`${index}:${file.name}`} className="font-medium">
              {file.name}
            </p>
          ))}
          {opening.error ? (
            <>
              <p className="text-danger">{errorMessage(opening.error, t)}</p>
              <Button onClick={closeOpening}>{t('device.close')}</Button>
            </>
          ) : (
            <p className="flex items-center gap-2 text-muted">
              <Status state="busy" label={t('launch.receiving')} />
              {t('launch.receiving')}
            </p>
          )}
        </div>
      </Lobby>
    );
  }
  if (pdfs.length > 0) {
    return (
      <Crash at={pathname} message={t('error.unexpected')} className="min-h-dvh">
        <Suspense fallback={<div className="min-h-dvh bg-surface" />}>
          <DevicePdfs files={pdfs} onClose={closePdfs} />
        </Suspense>
      </Crash>
    );
  }
  const door = rememberedDoor();
  if (door && !setup) return <Navigate to={door} replace />;
  return <Lobby>{setup ? <SetupForm /> : <LoginForm />}</Lobby>;
}

function OpenedFirst() {
  const first = opener()?.files[0];
  return first ? <Navigate to={nodeHref(first)} replace /> : null;
}

function Followed() {
  useFollowed();
  return null;
}

export default function App() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const session = useSession();
  useThemeAt(pathname, Boolean(session.data?.user && !session.data.user.visitor));
  const unprintable =
    pathname.startsWith('/print/') &&
    (session.isError || (session.isSuccess && !session.data.user));

  useEffect(takeNewRelease, [pathname]);

  useEffect(() => {
    if (unprintable) void import('./printing').then(({ unprinted }) => unprinted());
  }, [unprintable]);

  if (pathname === '/connect') return <ConnectPage />;
  if (session.isPending) return <div className="min-h-dvh bg-surface" />;
  if (session.isError) {
    return (
      <Lobby>
        {unavailable(session.error) ? (
          <p role="status" className="flex items-center gap-2 text-muted">
            <Status state="busy" label={t('status.away')} />
            {t('status.away')}
          </p>
        ) : (
          <p className="text-danger">
            {t('status.down')}: {session.error.message}
          </p>
        )}
      </Lobby>
    );
  }
  if ((pathname.startsWith('/o/') || pathname.startsWith('/v/')) && !session.data.setup) {
    return (
      <Crash at={pathname} message={t('error.unexpected')} className="min-h-dvh">
        <Routes>
          <Route path="/o/:token" element={<OutsidePage />} />
          <Route path="/v/:key" element={<VisitPage />} />
        </Routes>
      </Crash>
    );
  }
  if (
    (!session.data.user || session.data.user.visitor) &&
    pathname.startsWith('/meet/') &&
    pathname !== '/meet/new' &&
    !session.data.setup
  ) {
    return (
      <Crash at={pathname} message={t('error.unexpected')} className="min-h-dvh">
        <Routes>
          <Route path="/meet/:id" element={<GuestMeetingPage />} />
        </Routes>
      </Crash>
    );
  }
  const approval = /^\/seat\/([a-z2-9]{12})$/.exec(pathname);
  if (approval) return <SeatApprovalPage key={approval[1]} reference={approval[1]} />;
  if (!session.data.user) return <SignedOut setup={session.data.setup} />;
  if (!session.data.user.visitor) forgetDoor();
  if (session.data.due) {
    return (
      <Lobby>
        <Due due={session.data.due} />
      </Lobby>
    );
  }
  // Before the visitor's routes: the printer counts a document's pages as whoever changed it last,
  // a visitor too, and waits two minutes on a page that never tells it is laid out.
  if (pathname.startsWith('/print/')) {
    return (
      <Crash at={pathname} message={t('error.unexpected')} className="min-h-dvh">
        <Routes>
          <Route path="/print/:node" element={<PrintPage />} />
          <Route path="/print/:node/slides" element={<SlidesPrintPage />} />
        </Routes>
      </Crash>
    );
  }
  if (session.data.user.visitor && isAlone() && opener()) {
    return (
      <Crash at={pathname} message={t('error.unexpected')} className="min-h-dvh">
        <Shell alone>
          <Crash at={pathname} message={t('error.unexpected')} className="h-full">
            <Suspense fallback={<Loading />}>
              <Routes>
                <Route path="/d/:node" element={<DocumentPage />} />
                <Route path="/d/:node/:tab" element={<DocumentPage />} />
                <Route path="/p/:node" element={<FilePage />} />
                <Route path="/help/:section?/:article?" element={<HelpPage />} />
                <Route path="*" element={<OpenedFirst />} />
              </Routes>
            </Suspense>
          </Crash>
        </Shell>
        <OpenerLaunches />
        <JobBar />
      </Crash>
    );
  }
  if (session.data.user.visitor) {
    return (
      <Crash at={pathname} message={t('error.unexpected')} className="min-h-dvh">
        <Shell>
          <Crash at={pathname} message={t('error.unexpected')} className="h-full">
            <Suspense fallback={<Loading />}>
              <Routes>
                <Route path="/shared" element={<FilesPage />} />
                <Route path="/f/:folder" element={<FilesPage />} />
                <Route path="/d/:node" element={<DocumentPage />} />
                <Route path="/d/:node/:tab" element={<DocumentPage />} />
                <Route path="/d/:node/versions/:version/:tab?" element={<VersionPage />} />
                <Route path="/p/:node" element={<FilePage />} />
                <Route path="/help/:section?/:article?" element={<HelpPage />} />
                <Route path="*" element={<Navigate to="/shared" replace />} />
              </Routes>
            </Suspense>
          </Crash>
        </Shell>
        <JobBar />
      </Crash>
    );
  }
  if (pathname === '/agents/consent') {
    return <ConsentPage />;
  }
  if (pathname === '/authorize') {
    return <AuthorizePage />;
  }
  if (pathname === BESIDE) {
    return (
      <Crash at={pathname} message={t('error.unexpected')} className="min-h-dvh">
        <Suspense fallback={<Loading />}>
          <WorkspaceBeside />
        </Suspense>
        <PushBridge />
      </Crash>
    );
  }
  if (pathname === START) {
    return (
      <Crash at={pathname} message={t('error.unexpected')} className="min-h-dvh">
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/start" element={<LinksPage alone />} />
          </Routes>
        </Suspense>
        <JobBar />
        <Followed />
        <PushBridge />
      </Crash>
    );
  }
  if (pathname.startsWith('/meet/')) {
    return (
      <Crash at={pathname} message={t('error.unexpected')} className="min-h-dvh">
        <Routes>
          <Route path="/meet/:id" element={<MeetingPage />} />
        </Routes>
        <Followed />
        <Ringing />
        <PushBridge />
        <LaunchesElsewhere />
      </Crash>
    );
  }
  if (opener()) {
    return (
      <Lobby>
        <Claim />
      </Lobby>
    );
  }
  if (isAlone()) {
    return (
      <Crash at={pathname} message={t('error.unexpected')} className="min-h-dvh">
        <VaultProvider>
          <Shell alone>
            <Crash at={pathname} message={t('error.unexpected')} className="h-full">
              <Suspense fallback={<Loading />}>
                <Routes>
                  <Route path="/opened/:key" element={<OpenedPage />} />
                  <Route path="/d/:node" element={<DocumentPage />} />
                  <Route path="/d/:node/:tab" element={<DocumentPage />} />
                  <Route path="/d/:node/versions/:version/:tab?" element={<VersionPage />} />
                  <Route path="/p/:node" element={<FilePage />} />
                  <Route path="*" element={<ToMain />} />
                </Routes>
              </Suspense>
            </Crash>
          </Shell>
        </VaultProvider>
        <JobBar />
        <PushBridge />
      </Crash>
    );
  }
  if (pathname.startsWith('/present/')) {
    return (
      <Crash at={pathname} message={t('error.unexpected')} className="min-h-dvh">
        <Routes>
          <Route path="/present/:node" element={<PresentPage />} />
        </Routes>
        <LaunchesElsewhere />
      </Crash>
    );
  }
  return (
    <Crash at={pathname} message={t('error.unexpected')} className="min-h-dvh">
      <VaultProvider>
        <Shell>
          <Crash at={pathname} message={t('error.unexpected')} className="h-full">
            <Suspense fallback={<Loading />}>
              <Routes>
                <Route path="/" element={<TodayPage />} />
                <Route path="/documents" element={<FilesPage />} />
                <Route path="/f/:folder" element={<FilesPage />} />
                <Route path="/d/:node" element={<DocumentPage />} />
                <Route path="/d/:node/:tab" element={<DocumentPage />} />
                <Route path="/d/:node/versions/:version/:tab?" element={<VersionPage />} />
                <Route path="/p/:node" element={<FilePage />} />
                <Route path="/notes" element={<NotesPage />} />
                <Route path="/links" element={<LinksPage />} />
                <Route path="/boards" element={<FilesPage />} />
                <Route path="/boards/:group" element={<FilesPage />} />
                <Route path="/workspace" element={<WorkspacePage />} />
                <Route path="/search" element={<SearchPage />} />
                <Route path="/help/:section?/:article?" element={<HelpPage />} />
                <Route path="/company" element={<FilesPage />} />
                <Route path="/shared" element={<FilesPage />} />
                <Route path="/favourites" element={<FilesPage />} />
                <Route path="/share" element={<SharingPage />} />
                <Route path="/trash" element={<TrashPage />} />
                <Route path="/users" element={<UsersPage />} />
                <Route path="/resources" element={<ResourcesPage />} />
                <Route path="/retention" element={<RetentionPage />} />
                <Route path="/workdays" element={<WorkdaysPage />} />
                <Route path="/tasks" element={<TasksPage />} />
                <Route path="/ai" element={<AiPage />} />
                <Route path="/providers" element={<ProvidersPage />} />
                <Route path="/applications" element={<ApplicationsPage />} />
                <Route path="/health" element={<HealthPage />} />
                <Route path="/network" element={<NetworkPage />} />
                <Route path="/journal" element={<JournalPage />} />
                <Route path="/settings/:section?" element={<SettingsPage />} />
                <Route path="/admin" element={<AdminPage />} />
                <Route path="/mail" element={<MailPage />} />
                <Route path="/mail/:folder" element={<MailPage />} />
                <Route path="/mail/:folder/:message" element={<MailPage />} />
                <Route path="/contacts/:contact?" element={<ContactsPage />} />
                <Route path="/chat/:conversation?" element={<ChatPage />} />
                <Route path="/calendar/:view?/:date?" element={<CalendarPage />} />
                <Route path="/vault/:collection?/:item?" element={<VaultPage />} />
                <Route path="/files/:source?" element={<FilesPage />} />
                <Route path="/computers/*" element={<ComputersPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </Crash>
        </Shell>
      </VaultProvider>
      <JobBar />
      <Ringing />
      <PushBridge />
    </Crash>
  );
}
