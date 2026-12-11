import { Network, Pencil, Power, PowerOff, RotateCw, Unplug, Zap } from 'lucide-react';
import { ApiError } from '../api';
import { ChoiceList } from '../choice';
import { ConfirmDialog, Modal, NameDialog } from '../dialogs';
import { isMessageKey, useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { MenuItem, MenuSub } from '../menu';
import { sideRow } from '../styles';
import {
  refusalText,
  useEquipmentActed,
  type EquipmentPort,
  type SiteMapNode,
  type SiteSegment,
} from './data';

/** What is asked of a switch or access point from its card's menu. */
export type EquipmentAsked = 'ports' | 'name' | 'restart';

export function equipmentRefusal(error: Error, t: (key: MessageKey) => string): string {
  const key =
    error instanceof ApiError && error.code?.startsWith('equipment_')
      ? `sites.equipment.error.${error.code.slice('equipment_'.length)}`
      : '';
  return isMessageKey(key) ? t(key) : refusalText(error, t);
}

/** Whether the card is of a switch or access point a system manages. */
export function managed(node: SiteMapNode): boolean {
  return (node.kind === 'switch' || node.kind === 'ap') && !!node.connector && !!node.mac;
}

/** A managed switch's or access point's items in its card's menu; what its system cannot do is
    disabled. */
export function EquipmentItems({
  node,
  ask,
}: {
  node: SiteMapNode;
  ask: (what: EquipmentAsked) => void;
}) {
  const { t } = useI18n();
  const can = new Set(node.can);
  return (
    <>
      {!!node.ports?.length && (
        <MenuItem icon={Network} label={t('sites.equipment.ports')} onSelect={() => ask('ports')} />
      )}
      <MenuItem
        icon={Pencil}
        label={t('sites.equipment.rename')}
        disabled={!can.has('name')}
        onSelect={() => ask('name')}
      />
      <MenuItem
        icon={RotateCw}
        label={t('sites.equipment.restart')}
        disabled={!can.has('restart')}
        onSelect={() => ask('restart')}
      />
    </>
  );
}

/** The dialog of what was asked of a switch or access point. */
export function EquipmentDialog({
  site,
  node,
  asked,
  segments,
  onFailed,
  onClose,
}: {
  site: number;
  node: SiteMapNode;
  asked: EquipmentAsked;
  segments: SiteSegment[];
  /** A restart refused after its dialog closed. */
  onFailed: (error: Error) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const acted = useEquipmentActed(site, node.connector!);
  const mac = node.mac!;
  if (asked === 'name')
    return (
      <NameDialog
        heading={t('sites.equipment.rename')}
        submitLabel={t('sites.save')}
        held={node.name}
        maxLength={64}
        onSubmit={(name) => acted.mutateAsync({ action: 'name', mac, name })}
        onDone={onClose}
        onClose={onClose}
      />
    );
  if (asked === 'restart')
    return (
      <ConfirmDialog
        heading={t('sites.equipment.restart')}
        confirmLabel={t('sites.equipment.restart')}
        onConfirm={() => acted.mutate({ action: 'restart', mac }, { onError: onFailed })}
        onClose={onClose}
      >
        {node.name}
      </ConfirmDialog>
    );
  return (
    <Modal heading={node.name} onClose={onClose}>
      <Ports node={node} segments={segments} acted={acted} />
      {acted.error && (
        <p role="alert" className="text-sm text-danger">
          {equipmentRefusal(acted.error, t)}
        </p>
      )}
    </Modal>
  );
}

function Ports({
  node,
  segments,
  acted,
}: {
  node: SiteMapNode;
  segments: SiteSegment[];
  acted: ReturnType<typeof useEquipmentActed>;
}) {
  const { t, formatNumber } = useI18n();
  const can = new Set(node.can);
  const mac = node.mac!;
  const busy = acted.isPending;
  const segmentOf = (port: EquipmentPort) =>
    port.vlan == null ? undefined : segments.find((each) => each.vlan === port.vlan)?.name;
  const menu = (_: EquipmentPort[], port: EquipmentPort) => (
    <>
      <MenuItem
        icon={Zap}
        label={t('sites.equipment.cycle')}
        disabled={busy || !can.has('cycle') || !port.power || port.carries}
        onSelect={() => acted.mutate({ action: 'cycle', mac, port: port.idx })}
      />
      {port.power != null && (
        <MenuItem
          icon={port.power ? PowerOff : Power}
          label={t(port.power ? 'sites.equipment.powerOff' : 'sites.equipment.powerOn')}
          disabled={busy || !can.has('power') || (port.power && port.carries)}
          onSelect={() => acted.mutate({ action: 'power', mac, port: port.idx, on: !port.power })}
        />
      )}
      <MenuItem
        icon={port.enabled ? Unplug : Power}
        label={t(port.enabled ? 'sites.equipment.disable' : 'sites.equipment.enable')}
        disabled={busy || !can.has('enabled') || (port.enabled && port.carries)}
        onSelect={() => acted.mutate({ action: 'enabled', mac, port: port.idx, on: !port.enabled })}
      />
      <MenuSub
        icon={Network}
        label={t('sites.segment')}
        disabled={busy || !can.has('vlan') || port.carries || segments.length === 0}
      >
        {segments.map((each) => (
          <MenuItem
            key={each.name}
            icon={Network}
            label={each.name}
            checked={each.vlan === port.vlan}
            onSelect={() => acted.mutate({ action: 'vlan', mac, port: port.idx, vlan: each.vlan })}
          />
        ))}
      </MenuSub>
    </>
  );
  return (
    <ChoiceList
      items={node.ports ?? []}
      idOf={(each) => each.idx}
      label={t('sites.equipment.ports')}
      rowClass="rounded"
      menu={menu}
      whole
    >
      {(port) => (
        <span className={`${sideRow} flex-1`}>
          <span className="w-8 shrink-0 text-right tabular-nums">{formatNumber(port.idx)}</span>
          <span className="min-w-0 flex-1 truncate">{port.name}</span>
          <span className="truncate text-muted">
            {[
              port.enabled ? '' : t('sites.equipment.disabled'),
              port.up && port.speed ? `${formatNumber(port.speed)} Mb/s` : '',
              port.poe != null ? `${formatNumber(port.poe)} W` : '',
              segmentOf(port) ?? '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
      )}
    </ChoiceList>
  );
}
