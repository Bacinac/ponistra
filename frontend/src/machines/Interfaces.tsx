import { useI18n } from '../i18n';
import { useResources, type NetworkState, type Resources } from './api';
import { Loaded, Pill, table, useFormats } from './parts';

type Interface = Resources['interfaces'][number];
type Kind = 'port' | 'bridge' | 'vlan' | 'wifi' | 'bond';

interface Row extends Omit<Interface, 'kind' | 'state'> {
  kind: Kind;
  carrier: boolean;
}

const KINDS: Record<string, Kind> = { bridge: 'bridge', vlan: 'vlan', wifi: 'wifi', bond: 'bond' };

/** The machine's interfaces: the links of its network, where it has one, with their speed, then
 * the others. */
export function Interfaces({ network }: { network?: NetworkState }) {
  const resources = useResources();
  const links = network?.links ?? [];
  const rows = (interfaces: Interface[]): Row[] => [
    ...links.map((link) => ({
      ...link,
      addresses: link.addresses ?? [],
      speed: interfaces.find((each) => each.name === link.name)?.speed,
    })),
    ...interfaces
      .filter((each) => !links.some((link) => link.name === each.name))
      .map(({ kind, state, ...each }) => ({
        ...each,
        kind: KINDS[kind] ?? 'port',
        carrier: state === 'up',
      })),
  ];
  if (links.length > 0)
    return <InterfaceTable rows={rows(resources.data?.interfaces ?? [])} network={network} />;
  return (
    <Loaded query={resources}>{(data) => <InterfaceTable rows={rows(data.interfaces)} />}</Loaded>
  );
}

function InterfaceTable({ rows, network }: { rows: Row[]; network?: NetworkState }) {
  const { t } = useI18n();
  const format = useFormats();
  if (rows.length === 0) return null;
  return (
    <div className="overflow-x-auto">
      <table className={table}>
        <thead>
          <tr>
            <th>{t('machine.network.link')}</th>
            <th>{t('machine.network.kind')}</th>
            <th>{t('machine.network.mac')}</th>
            <th>{t('machine.state')}</th>
            <th>{t('machine.addresses')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name}>
              <td className="font-medium">
                {row.name}
                {row.kind === 'port' && !!row.mac && row.mac === network?.config.uplink && (
                  <span className="block text-xs text-muted">{t('machine.network.uplink')}</span>
                )}
                {network?.config.guest_ports?.includes(row.mac) && (
                  <span className="block text-xs text-muted">{t('machine.network.guestPort')}</span>
                )}
              </td>
              <td>{t(`machine.network.kind.${row.kind}`)}</td>
              <td className="font-mono text-xs">{row.mac || '—'}</td>
              <td>
                <Pill tone={row.carrier ? 'ok' : 'quiet'}>
                  {t(row.carrier ? 'machine.network.carrier' : 'machine.network.noCarrier')}
                </Pill>
                {row.speed ? (
                  <span className="ml-2 text-xs whitespace-nowrap text-muted">
                    {format.number(row.speed)} Mb/s
                  </span>
                ) : null}
              </td>
              <td className="font-mono text-xs">{row.addresses.join(', ') || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
