import { TextLink } from '../controls';
import { useI18n } from '../i18n';
import type { Door } from './data';

/** Where a guest's container is reached: the guest's address and port, the way there where it
 * speaks TCP, and the names the site publishes it under, or that it is open without one. */
export function Doors({ doors }: { doors: Door[] | undefined }) {
  const { t } = useI18n();
  if (!doors?.length) return null;
  return (
    <span>
      {doors.map((each, index) => {
        const at = `${each.address}:${each.port}`;
        const udp = each.protocol !== 'tcp';
        return (
          <span key={`${each.port}/${each.protocol}`} className="whitespace-nowrap">
            {index > 0 && ' · '}
            {each.address && !udp ? (
              <TextLink
                href={`${each.scheme || 'http'}://${at}`}
                target="_blank"
                rel="noreferrer"
                className="font-mono"
                onClick={(event) => event.stopPropagation()}
              >
                {at}
              </TextLink>
            ) : (
              <span className="font-mono">
                {each.address ? at : `:${each.port}`}
                {udp && `/${each.protocol}`}
              </span>
            )}{' '}
            {each.published.length > 0 ? (
              <span className="text-ink">{each.published.join(', ')}</span>
            ) : (
              <span>{t('docker.notPublished')}</span>
            )}
          </span>
        );
      })}
    </span>
  );
}
