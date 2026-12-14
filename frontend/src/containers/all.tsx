import { useSession } from '../auth';
import { Loading } from '../frame';
import { useI18n } from '../i18n';
import { PageHead } from '../pageHead';
import { DockerHostsSection } from './admin';
import { dockerError, useEverywhere } from './data';
import { DockerLine, ServerLines } from './line';

/** Every Docker host the user reaches (RC43, RC44), a line each, those with a failure first. An
 * administrator sets up the hosts below. */
export function ContainersView() {
  const { t } = useI18n();
  const admin = Boolean(useSession().data?.user?.is_admin);
  const everywhere = useEverywhere();
  const hosts = everywhere.data?.hosts;
  return (
    <div className="flex w-full flex-col gap-4">
      <PageHead title={t('docker.kind.containers')} />
      {everywhere.isPending && <Loading />}
      {everywhere.error && (
        <p className="text-sm whitespace-pre-wrap text-danger">
          {dockerError(everywhere.error, t)}
        </p>
      )}
      {hosts?.length === 0 && !admin && (
        <p className="text-sm text-muted">{t('docker.hostNone')}</p>
      )}
      {hosts && hosts.length > 0 && (
        <ServerLines>
          {hosts.map((each) => (
            <li key={each.host}>
              <DockerLine host={each} />
            </li>
          ))}
        </ServerLines>
      )}
      {admin && <DockerHostsSection />}
    </div>
  );
}
