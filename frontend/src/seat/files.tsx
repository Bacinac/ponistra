import { FolderSync } from 'lucide-react';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import type { Places } from '../machines/contract';
import { EVERY } from './api';
import { Page, Unread } from './rows';
import { useAction, useSetting, usePerson } from './seatData';
import { Check } from '../controls';
import { Problem } from '../machines/parts';

const FILES = ['seat', 'files'] as const;

/** Whether the workstation's user reaches this machine's files from Ponistra: only the person at
 * the machine allows it, and Ponistra naming another user takes the consent back. */
export function FilesPage() {
  const { t } = useI18n();
  // The agent refuses the files while nobody sits at the screen; asking anyway logs a failure.
  const person = usePerson();
  const seated = person.data?.mode === 'local' || !!person.data?.person;
  const places = useSetting<Places>('files', EVERY, seated);
  const change = useAction(FILES);
  return (
    <Page title={t('seat.page.files')}>
      {person.data && !seated ? (
        <p className="text-sm text-muted">{t('seat.error.noSession')}</p>
      ) : !person.data ? (
        <Unread error={person.error} />
      ) : places.data ? (
        <Headed icon={FolderSync} heading={t('seat.files.remote')}>
          <Check
            label={t('seat.files.allow')}
            checked={places.data.remote}
            disabled={change.isPending}
            onChange={(allow) =>
              change.mutate({ path: 'files/remote', method: 'PUT', body: { allow } })
            }
          />
          <Problem message={change.message} />
        </Headed>
      ) : (
        <Unread error={places.error} />
      )}
    </Page>
  );
}
