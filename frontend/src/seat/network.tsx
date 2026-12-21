import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { Cable, CircleCheck, ExternalLink, Globe, TriangleAlert, Wifi } from 'lucide-react';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { primaryButton } from '../styles';
import type { Cause, SeatInterface, SeatNetwork } from '../machines/contract';
import { EVERY, read } from './api';
import { failure } from './failure';
import { Page } from './rows';
import { WifiSection } from './wifi';

const NETWORK = ['seat', 'network'] as const;

export function useStatus() {
  return useQuery({
    queryKey: NETWORK,
    queryFn: () => read<SeatNetwork>('network'),
    refetchInterval: EVERY,
    retry: false,
  });
}

export function NetworkPage() {
  const { t } = useI18n();
  const status = useStatus();
  return (
    <Page title={t('seat.page.network')}>
      <Reason status={status} />
      <WifiSection />
    </Page>
  );
}

const CAUSES: Record<Cause, [MessageKey, MessageKey?]> = {
  ok: ['seat.cause.ok'],
  'not-configured': ['seat.cause.notConfigured', 'seat.cause.notConfigured.text'],
  'no-link': ['seat.cause.noLink', 'seat.cause.noLink.text'],
  'no-address': ['seat.cause.noAddress', 'seat.cause.noAddress.text'],
  'no-dns': ['seat.cause.noDns', 'seat.cause.noDns.text'],
  portal: ['seat.cause.portal', 'seat.cause.portal.text'],
  unreachable: ['seat.cause.unreachable', 'seat.cause.unreachable.text'],
};

export function networkHeading(cause: Cause): MessageKey {
  return CAUSES[cause]?.[0] ?? 'seat.cause.unknown';
}

function host(address: string | undefined): string {
  try {
    return address ? new URL(address).host : '';
  } catch {
    return address ?? '';
  }
}

function Link({ link }: { link: SeatInterface }) {
  const { t } = useI18n();
  const Icon = link.wireless ? Wifi : Cable;
  // Link-local addresses come with every link and tell nothing about the network.
  const addresses = (link.addresses ?? []).filter((address) => !address.startsWith('fe80:'));
  const state = !link.carrier
    ? t('seat.link.down')
    : addresses.length
      ? addresses.join(', ')
      : t('seat.link.noAddress');
  return (
    <li className="flex min-w-0 flex-wrap items-center gap-2 py-3">
      <Icon size={16} aria-hidden className="shrink-0" />
      <span>
        {t(link.wireless ? 'seat.link.wireless' : 'seat.link.cable')} ({link.name})
      </span>
      <span className="ml-auto min-w-0 break-all text-muted">{state}</span>
    </li>
  );
}

/** Why Ponistra has not opened, with what the person at the seat can do about it. */
export function Reason({ status }: { status: UseQueryResult<SeatNetwork, Error> }) {
  const { t } = useI18n();
  if (status.error && !status.data) {
    return (
      <section className="ponistra-card flex flex-col gap-2 p-5">
        <h2 className="text-lg font-semibold">{t('seat.agentDown')}</h2>
        <p role="alert" className="text-danger">
          {failure(status.error, t)}
        </p>
      </section>
    );
  }
  if (!status.data) return <p className="text-muted">{t('seat.checking')}</p>;
  const { cause, ponistra, portal_url, detail } = status.data;
  const [, text] = CAUSES[cause] ?? ['seat.cause.unknown', 'seat.cause.unknown.text'];
  const links = status.data.interfaces ?? [];
  return (
    <section className="ponistra-card flex flex-col gap-3 p-5" aria-live="polite">
      <h2 className="flex items-center gap-3 text-base font-semibold">
        <span className="ponistra-symbol">
          {cause === 'ok' ? (
            <CircleCheck size={20} aria-hidden />
          ) : (
            <TriangleAlert className="text-danger" size={20} aria-hidden />
          )}
        </span>
        {t(networkHeading(cause))}
      </h2>
      {text && <p>{t(text).replace('{address}', host(ponistra) || 'Ponistra')}</p>}
      {cause === 'portal' && portal_url && (
        <a
          className={`${primaryButton} self-start`}
          href={portal_url}
          target="_blank"
          rel="noopener noreferrer"
        >
          <ExternalLink size={16} aria-hidden />
          {t('seat.portal')}
        </a>
      )}
      {detail && <p className="text-sm break-words text-muted">{detail}</p>}
      {(links.length > 0 || ponistra) && (
        <ul className="flex flex-col divide-y divide-line rounded-xl bg-surface px-3 text-sm">
          {links.map((link) => (
            <Link key={link.name} link={link} />
          ))}
          {ponistra && (
            <li className="flex min-w-0 flex-wrap items-center gap-2 py-3">
              <Globe size={16} aria-hidden className="shrink-0" />
              <span>{t('machine.ponistra')}</span>
              <span className="ml-auto min-w-0 break-all text-muted">{host(ponistra)}</span>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
