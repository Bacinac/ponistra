import { CircleHelp } from 'lucide-react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { helpFrom, useHelpKey } from './helpOpen';
import { useI18n } from './i18n';
import { IconButton } from './controls';

/** The help about the page the user is on, as F1 opens it. */
export function HelpButton() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return (
    <IconButton
      label={t('help.title')}
      title={`${t('help.title')} (F1)`}
      onClick={() => void navigate(helpFrom(pathname))}
      className="shrink-0"
    >
      <CircleHelp size={18} />
    </IconButton>
  );
}

/** The root of a page with the help built in: F1 opens it over any of its screens. */
export function HelpKeyed() {
  useHelpKey();
  return <Outlet />;
}
