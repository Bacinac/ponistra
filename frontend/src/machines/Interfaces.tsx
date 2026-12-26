import { Boxes, Pencil, Server } from 'lucide-react';
import { useState } from 'react';
import { useI18n } from '../i18n';
import { ContextMenuArea, MenuItem } from '../menu';
import { useMenuPress } from '../press';
import { linkPath, useRenamed, useResources } from './api';
import type { MachineInterface, NetworkState } from './contract';
import { shown } from './names';
import { Rename } from './Rename';
import { Loaded, table } from './parts';
import { useFormats } from './words';
import { Status, Tip, Wide } from '../controls';

type Kind = 'port' | 'bridge' | 'vlan' | 'wifi' | 'bond';

interface Row extends Omit<MachineInterface, 'kind' | 'state'> {
  kind: Kind;
  carrier: boolean;
  title?: string;
  /** A link of the machine's network, which takes a name people give it. */
  link?: boolean;
}

const KINDS: Record<string, Kind> = { bridge: 'bridge', vlan: 'vlan', wifi: 'wifi', bond: 'bond' };

/** The machine's interfaces: the links of its network, where it has one, with their speed, then
 * the others. */
export function Interfaces({ network }: { network?: NetworkState }) {
  const resources = useResources();
  const links = network?.links ?? [];
  const rows = (interfaces: MachineInterface[]): Row[] => [
    ...links.map((link) => ({
      ...link,
      kind: KINDS[link.kind] ?? 'port',
      link: true,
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
  if (rows.length === 0) return null;
  return (
    <Wide>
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
            <InterfaceRow key={row.name} row={row} network={network} />
          ))}
        </tbody>
      </table>
    </Wide>
  );
}

function InterfaceRow({ row, network }: { row: Row; network?: NetworkState }) {
  const { t } = useI18n();
  const format = useFormats();
  const [renaming, setRenaming] = useState(false);
  const renamed = useRenamed(linkPath(row.name));
  const press = useMenuPress();
  const shownRow = (
    <tr {...(row.link ? press : {})}>
      <td className="font-medium">
        <span className="inline-flex items-center gap-1">
          {shown(row)}
          {row.kind === 'port' && !!row.mac && row.mac === network?.config.uplink && (
            <Tip text={t('machine.network.uplink')}>
              <Server aria-hidden size={14} className="text-muted" />
            </Tip>
          )}
          {network?.config.guest_ports?.includes(row.mac) && (
            <Tip text={t('machine.network.guestPort')}>
              <Boxes aria-hidden size={14} className="text-muted" />
            </Tip>
          )}
        </span>
        {row.title && <span className="block font-mono text-xs text-muted">{row.name}</span>}
        {renaming && (
          <Rename
            title={row.title ?? ''}
            name={row.name}
            renamed={renamed}
            onClose={() => setRenaming(false)}
          />
        )}
      </td>
      <td>{t(`machine.network.kind.${row.kind}`)}</td>
      <td className="font-mono text-xs">{row.mac || '—'}</td>
      <td>
        <Status
          state={row.carrier ? 'ok' : 'off'}
          label={t(row.carrier ? 'machine.network.carrier' : 'machine.network.noCarrier')}
        />
        {row.speed ? (
          <span className="ml-2 text-xs whitespace-nowrap text-muted">
            {format.number(row.speed)} Mb/s
          </span>
        ) : null}
      </td>
      <td className="font-mono text-xs">{row.addresses.join(', ') || '—'}</td>
    </tr>
  );
  if (!row.link) return shownRow;
  return (
    <ContextMenuArea
      items={
        <MenuItem icon={Pencil} label={t('computers.rename')} onSelect={() => setRenaming(true)} />
      }
    >
      {shownRow}
    </ContextMenuArea>
  );
}
