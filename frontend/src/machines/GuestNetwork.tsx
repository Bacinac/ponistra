import { Pencil, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Cancel, Labelled, Modal, Picker } from '../dialogs';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { Button, IconButton, Input } from '../controls';
import { same } from '../same';
import {
  guestPath,
  MachineError,
  useGuestNetwork,
  useGuestVlans,
  useMachineWrite,
  useNetworks,
} from './api';
import type {
  Guest,
  GuestIp,
  GuestNic,
  GuestNicChange,
  GuestSettingsChange,
  GuestVlan,
} from './contract';
import { AddressFields } from './Network';
import type { AddressDraft } from './drafts';
import { card, Fact, Facts, Failure } from './parts';

export const LAN = 'lan';

const MAC = /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/;
const CIDR = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/;
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

const octets = (found: RegExpMatchArray | null) =>
  found && found.slice(1, 5).every((each) => Number(each) <= 255)
    ? found.slice(1, 5).reduce((sum, each) => sum * 256 + Number(each), 0)
    : null;

/** Whether `address` (with or without a prefix) lies in `subnet` (`192.168.20.0/24`). */
function within(address: string, subnet: string): boolean {
  const net = subnet.match(CIDR);
  const base = octets(net);
  const at = octets(address.split('/')[0].match(IPV4));
  if (base === null || at === null) return false;
  const size = 2 ** (32 - Number(net![5]));
  return Math.floor(at / size) === Math.floor(base / size);
}

const unicast = (mac: string) => MAC.test(mac) && (parseInt(mac.slice(0, 2), 16) & 1) === 0;

/** A VLAN on the LAN as people read it: its number and the site segment's name. */
function vlanText(vlan: number, offered: GuestVlan[] | undefined, untagged: string) {
  const found = offered?.find((each) => each.vlan === vlan);
  if (vlan === 0) return found?.name ?? untagged;
  return found?.name ? `${vlan} · ${found.name}` : String(vlan);
}

/** The VLAN of a NIC: on the LAN one of those the machine offers, elsewhere a tag typed. */
export function VlanField({
  network,
  value,
  set,
}: {
  network: string;
  value: string;
  set: (value: string) => void;
}) {
  const { t } = useI18n();
  const offered = useGuestVlans().data;
  const untagged = t('machine.guest.nic.untagged');
  if (network === LAN && offered && offered.length > 0)
    return (
      <Picker
        label={t('machine.network.vlan')}
        value={value || '0'}
        options={offered.map(
          (each) => [String(each.vlan), vlanText(each.vlan, offered, untagged)] as const,
        )}
        onChange={set}
      />
    );
  return (
    <Labelled label={t('machine.network.vlan')}>
      {(id) => (
        <Input
          id={id}
          value={value === '0' ? '' : value}
          inputMode="numeric"
          placeholder={untagged}
          onChange={(event) => set(event.target.value)}
          aria-invalid={value !== '' && !validTag(value)}
        />
      )}
    </Labelled>
  );
}

const validTag = (value: string) =>
  value === '' || value === '0' || (/^\d+$/.test(value) && Number(value) <= 4094);

/** A guest's NICs, each with its network, VLAN, MAC and the address written into the guest, and
 * the change of each. */
export function GuestNetwork({ guest }: { guest: Guest }) {
  const { t } = useI18n();
  const state = useGuestNetwork(guest.name);
  const offered = useGuestVlans().data;
  const [editing, setEditing] = useState<GuestNic | 'new' | null>(null);
  const heading = t('machine.network');
  if (!guest.nics)
    return (
      <Headed heading={heading}>
        <p role="alert" className="text-sm text-danger">
          {t('machine.guest.network.outdated')}
        </p>
      </Headed>
    );
  const nics = state.data?.nics ?? guest.nics;
  return (
    <Headed
      heading={heading}
      action={
        <IconButton onClick={() => setEditing('new')} label={t('machine.guest.nic.add')}>
          <Plus size={16} aria-hidden />
        </IconButton>
      }
    >
      <Failure error={state.error} />
      <div className="grid gap-3 sm:grid-cols-2">
        {nics.map((nic) => (
          <section key={nic.name} aria-label={nic.name} className={card}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">
                {nic.name}
                {nic.interface && nic.interface !== nic.name && (
                  <span className="ml-2 font-mono text-xs font-normal text-muted">
                    {nic.interface}
                  </span>
                )}
              </h3>
              <IconButton onClick={() => setEditing(nic)} label={t('machine.guest.nic.change')}>
                <Pencil size={16} aria-hidden />
              </IconButton>
            </div>
            <Facts>
              <Fact label="machine.network">
                {nic.network === LAN ? t('machine.network.lan') : nic.network}
              </Fact>
              <Fact label="machine.network.vlan">
                {nic.network === LAN
                  ? vlanText(nic.vlan ?? 0, offered, t('machine.guest.nic.untagged'))
                  : (nic.vlan ?? '—')}
              </Fact>
              <Fact label="machine.network.mac">
                <span className="font-mono text-xs">{nic.mac}</span>
              </Fact>
              <Fact label="machine.network.address">
                <IpText ip={nic.ip} addresses={nic.addresses} />
              </Fact>
            </Facts>
          </section>
        ))}
      </div>
      {editing && state.data && (
        <NicForm
          guest={guest}
          nic={editing === 'new' ? undefined : editing}
          nics={nics}
          setup={state.data.setup}
          reason={state.data.reason}
          onClose={() => setEditing(null)}
        />
      )}
    </Headed>
  );
}

function IpText({ ip, addresses }: { ip?: GuestIp; addresses: string[] }) {
  const { t } = useI18n();
  const written =
    ip?.mode === 'static'
      ? [ip.address, ip.gateway && `→ ${ip.gateway}`].filter(Boolean).join(' ')
      : ip
        ? t('machine.network.mode.dhcp')
        : t('machine.guest.ip.own');
  const now = addresses.filter((each) => each !== ip?.address);
  return (
    <span className={ip?.mode === 'static' ? 'font-mono text-xs' : undefined}>
      {written}
      {now.length > 0 && (
        <span className="block font-mono text-xs text-muted">{now.join(', ')}</span>
      )}
    </span>
  );
}

const draftOf = (ip?: GuestIp): AddressDraft => ({
  mode: ip ? ip.mode : 'none',
  address: ip?.address ?? '',
  gateway: ip?.gateway ?? '',
  dns: (ip?.dns ?? []).join(', '),
});

function ipOf(draft: AddressDraft): GuestIp | undefined {
  if (draft.mode === 'none') return undefined;
  if (draft.mode === 'dhcp') return { mode: 'dhcp' };
  const dns = draft.dns
    .split(/[\s,]+/)
    .map((each) => each.trim())
    .filter(Boolean);
  return {
    mode: 'static',
    address: draft.address.trim(),
    ...(draft.gateway.trim() && { gateway: draft.gateway.trim() }),
    ...(dns.length > 0 && { dns }),
  };
}

/** One NIC changed, added or removed. The address goes into the guest only while the machine can
 * write it there; a running virtual machine that cannot take a NIC's change while it runs takes it
 * over a restart. */
function NicForm({
  guest,
  nic,
  nics,
  setup,
  reason,
  onClose,
}: {
  guest: Guest;
  nic?: GuestNic;
  nics: GuestNic[];
  setup: string;
  reason?: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const networks = useNetworks().data ?? [];
  const offered = useGuestVlans().data;
  const [network, setNetwork] = useState(nic?.network ?? LAN);
  const [vlan, setVlan] = useState(String(nic?.vlan ?? 0));
  const [mac, setMac] = useState(nic?.mac ?? '');
  const [address, setAddress] = useState(() => draftOf(nic?.ip));
  const held = { network, vlan, mac, address };
  const [opened] = useState(held);
  const save = useMachineWrite(
    (api, body: GuestSettingsChange) => api.send('PUT', guestPath(guest.name), body),
    onClose,
  );
  const tag = Number(vlan) || 0;
  const segment = network === LAN ? offered?.find((each) => each.vlan === tag) : undefined;
  // A static address starts from its segment's gateway and DNS.
  const setDraft = (next: AddressDraft) =>
    setAddress(
      next.mode === 'static' && address.mode !== 'static' && segment
        ? {
            ...next,
            gateway: next.gateway || segment.gateway || '',
            dns: next.dns || (segment.dns ?? []).join(', '),
          }
        : next,
    );
  const ip = ipOf(address);
  const ipChanged = !same(address, opened.address);
  const nicChanged = network !== opened.network || vlan !== opened.vlan || mac !== opened.mac;
  const changed: GuestNicChange = {
    ...(nic && { name: nic.name }),
    ...((nicChanged || !nic) && { network, ...(tag > 0 && { vlan: tag }) }),
    ...(mac && mac !== nic?.mac && { mac }),
    ...(ipChanged && ip && { ip }),
  };
  const others = nics.filter((each) => each.name !== nic?.name).map(({ name }) => ({ name }));
  // Only a change a running VM cannot take live is cured by a restart; the agent's refusal to take
  // back an address it wrote gives the same reason as the state, and a removal is never restarted.
  const refused =
    guest.kind === 'vm' &&
    guest.status !== 'Stopped' &&
    save.error instanceof MachineError &&
    save.error.status === 409 &&
    save.error.message !== reason &&
    save.variables?.nics != null &&
    save.variables.nics.length >= nics.length;
  const staticAddress = address.address.trim();
  const valid =
    validTag(vlan) &&
    (mac === '' || unicast(mac)) &&
    (address.mode !== 'static' ||
      (CIDR.test(staticAddress) &&
        octets(staticAddress.split('/')[0].match(IPV4)) !== null &&
        (!segment?.subnet || within(staticAddress, segment.subnet)) &&
        (!address.gateway.trim() || within(address.gateway.trim(), staticAddress))));
  const send = (list: GuestNicChange[]) =>
    save.mutate({ nics: list, ...(refused && { restart: true }) });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    send(
      nic
        ? nics.map((each) => (each.name === nic.name ? changed : { name: each.name }))
        : [...others, changed],
    );
  };
  const modes: AddressDraft['mode'][] = [...(nic?.ip ? [] : (['none'] as const)), 'dhcp', 'static'];
  return (
    <Modal
      heading={nic ? `${t('machine.network')}: ${nic.name}` : t('machine.guest.nic.add')}
      onClose={onClose}
    >
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Picker
          label={t('machine.network')}
          value={network}
          options={[
            ...(offered === undefined || offered.length > 0
              ? [[LAN, t('machine.network.lan')] as const]
              : []),
            ...networks.map((each) => [each.name, each.name] as const),
            ...(network !== LAN && !networks.some((each) => each.name === network)
              ? [[network, network] as const]
              : []),
          ]}
          onChange={(chosen) => {
            setNetwork(chosen);
            setVlan('0');
          }}
        />
        <VlanField network={network} value={vlan} set={setVlan} />
        <Labelled label={t('machine.network.mac')}>
          {(id) => (
            <Input
              id={id}
              value={mac}
              spellCheck={false}
              autoComplete="off"
              className="font-mono"
              onChange={(event) => setMac(event.target.value.trim().toLowerCase())}
              aria-invalid={mac !== '' && !unicast(mac)}
            />
          )}
        </Labelled>
        <fieldset disabled={setup === ''} className="flex flex-col gap-2">
          <AddressFields
            draft={address}
            set={setDraft}
            modes={modes}
            machine
            modeLabel={(mode) =>
              mode === 'none' ? t('machine.guest.ip.own') : t(`machine.network.mode.${mode}`)
            }
            label={t('machine.network.address')}
          />
        </fieldset>
        {setup === '' && reason && <p className="text-sm text-muted">{reason}</p>}
        <Failure error={save.error} />
        <div className="flex flex-wrap justify-between gap-2">
          <div>
            {nic && (
              <Button tone="danger" disabled={save.isPending} onClick={() => send(others)}>
                {t('machine.guest.nic.remove')}
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Cancel />
            <Button
              type="submit"
              tone={refused ? 'danger' : 'primary'}
              disabled={save.isPending || !valid || (!!nic && same(held, opened))}
            >
              {t(refused ? 'machine.guest.saveRestart' : 'tree.save')}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
