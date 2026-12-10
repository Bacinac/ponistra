import { CircleHelp } from 'lucide-react';
import { useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { useI18n } from './i18n';
import { iconButton } from './styles';

/** The address of the help as seen from a page: the article about that screen, where there is one. */
export function helpFrom(pathname: string): string {
  return `/help?from=${encodeURIComponent(pathname)}`;
}

/** F1 opens the help on the article about the screen in front of the user. */
export function useHelpKey() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    function open(event: KeyboardEvent) {
      if (event.key !== 'F1') return;
      event.preventDefault();
      navigate(helpFrom(pathname));
    }
    window.addEventListener('keydown', open);
    return () => window.removeEventListener('keydown', open);
  }, [navigate, pathname]);
}

/** The help about the page the user is on, as F1 opens it. */
export function HelpButton() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return (
    <button
      type="button"
      aria-label={t('help.title')}
      title={`${t('help.title')} (F1)`}
      onClick={() => void navigate(helpFrom(pathname))}
      className={`${iconButton} shrink-0`}
    >
      <CircleHelp size={18} />
    </button>
  );
}

/** The root of a page with the help built in: F1 opens it over any of its screens. */
export function HelpKeyed() {
  useHelpKey();
  return <Outlet />;
}
