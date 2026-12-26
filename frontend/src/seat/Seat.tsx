import { LogIn, UserRound } from 'lucide-react';
import { useEffect } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router';
import { Brand, BrandIcon } from '../Brand';
import { HelpButton } from '../helpKey';
import { LANGUAGES, useI18n } from '../i18n';
import { sideRow } from '../styles';
import type { Locale } from '../machines/contract';
import { unauthorised } from './failure';
import { SEAT_PAGES } from './pages';
import { SignIn } from './person';
import { Unread } from './rows';
import { usePerson, useSetting, useStatus } from './seatData';

/** The desktop's settings, and its screen while Ponistra does not answer or nobody sits at a
 * machine joined to one: the session opens it at `/` and leaves it for Ponistra once the network
 * says `ok` and someone signed in. */
export function Seat() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const status = useStatus();
  const person = usePerson();
  if (unauthorised(status.error) || unauthorised(person.error)) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col justify-center gap-4 px-6">
        <Brand />
        <h1 className="text-2xl font-semibold">{t('seat.unauthorised')}</h1>
        <p>{t('seat.unauthorised.text')}</p>
      </main>
    );
  }
  if (!person.data) return <Unread error={person.error} />;
  const signedIn = person.data.person;
  const beforeLogin = person.data.mode === 'ponistra' && !signedIn;
  const pages = beforeLogin
    ? SEAT_PAGES.filter(({ path }) => ['network', 'bluetooth', 'keyboard'].includes(path))
    : SEAT_PAGES.filter(({ path }) => path !== 'taskbar' || signedIn);
  if (!signedIn && pathname === '/settings/taskbar')
    return <Navigate to={beforeLogin ? '/' : '/settings/appearance'} replace />;
  if (beforeLogin && !pages.some(({ path }) => pathname === `/settings/${path}`)) {
    return (
      <>
        <MachineLanguage />
        <SignIn guest={person.data.guest} />
      </>
    );
  }
  return (
    <div className="seat-settings flex min-h-dvh flex-col bg-surface md:flex-row">
      <aside className="flex flex-col gap-4 border-b border-line bg-panel px-3 py-4 md:w-64 md:shrink-0 md:border-r md:border-b-0">
        <div className="flex items-center justify-between gap-2 px-2">
          <div className="flex items-center gap-3 text-xl font-semibold">
            <BrandIcon />
            {t('seat.settings')}
          </div>
          <HelpButton />
        </div>
        <nav
          aria-label={t('seat.pages')}
          className="flex grow flex-wrap gap-1 md:flex-col md:flex-nowrap"
        >
          {beforeLogin && (
            <NavLink to="/" className={sideRow}>
              <LogIn size={16} aria-hidden className="shrink-0" />
              {t('auth.signIn')}
            </NavLink>
          )}
          {pages.map(({ path, label, icon: Icon }) => (
            <NavLink key={path} to={`/settings/${path}`} className={sideRow}>
              <Icon size={16} aria-hidden className="shrink-0" />
              {t(label)}
            </NavLink>
          ))}
          {signedIn && (
            <NavLink to="/settings/person" className={sideRow + ' md:mt-auto'}>
              <UserRound size={16} aria-hidden className="shrink-0" />
              <span className="truncate">{signedIn.name}</span>
            </NavLink>
          )}
        </nav>
      </aside>
      <main
        className={`w-full min-w-0 px-5 py-7 lg:px-10 lg:py-10 ${pathname === '/settings/appearance' ? 'max-w-6xl' : 'max-w-3xl'}`}
      >
        <MachineLanguage />
        <Outlet />
      </main>
    </div>
  );
}

/** The screen speaks the machine's language, whose one home is the machine, not the browser. */
function MachineLanguage() {
  const { language, setLanguage } = useI18n();
  const locale = useSetting<Locale>('locale', false);
  const machine = LANGUAGES.find((each) => each === locale.data?.language);
  useEffect(() => {
    if (machine && machine !== language) setLanguage(machine);
  }, [machine, language, setLanguage]);
  return null;
}
