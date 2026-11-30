import { Headed } from '../headed';
import { useI18n } from '../i18n';
import type { Places } from './api';
import { Check, Page, Problem, Unread, useAction, useSetting } from './rows';

const FILES = ['seat', 'files'] as const;

/** Whether the workstation's user reaches this machine's files from Ponistra: only the person at
 * the machine allows it, and Ponistra naming another user takes the consent back. */
export function FilesPage() {
  const { t } = useI18n();
  const places = useSetting<Places>('files');
  const change = useAction(FILES);
  return (
    <Page title={t('seat.page.files')}>
      {places.data ? (
        <Headed heading={t('seat.files.remote')}>
          <Check
            label={t('seat.files.allow')}
            checked={places.data.remote}
            disabled={change.isPending}
            onChange={(allow) =>
              change.mutate({ path: 'files/remote', method: 'PUT', body: { allow } })
            }
          />
          <p className="text-sm">
            <span className="text-muted">{t('seat.files.user')} </span>
            {places.data.user || <span className="text-muted">{t('seat.files.noUser')}</span>}
          </p>
          <Problem message={change.message} />
        </Headed>
      ) : (
        <Unread error={places.error} />
      )}
    </Page>
  );
}
