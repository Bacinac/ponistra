import { Activity, Network as NetworkIcon, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { Cancel, Labelled, Modal, Picker } from '../dialogs';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import {
  unsupported,
  useCarrier,
  useMachineWrite,
  useNetwork,
  useSiteState,
  type AddressMode,
} from './api';
import type {
  CarrierPort,
  NetworkAddress,
  NetworkConfig,
  NetworkLink,
  NetworkState,
} from './contract';
import { Interfaces } from './Interfaces';
import { shown } from './names';
import { Pair } from './Pair';
import { card, Fact, Facts, Failure, Loaded, table, useFormats } from './parts';
import { useSlots } from './slots';
import { same } from '../same';
import { Button, Check, IconButton, Input } from '../controls';

/** The machine's own network: what it is, and a change put on trial that undoes itself unless it
 * is confirmed from where the machine is reachable after it. While a site's model runs it, the
 * site is where it changes. `?port=<name>`, which a port's alert leads to, opens the change with
 * that port as the machine's, here or on the site's page. */
export function Network() {
  const network = useNetwork();
  const site = useSiteState();
  const sitePage = useSlots().site;
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState(false);
  const { t } = useI18n();
  // An agent older than the site's model has none, and its network is its own.
  const model = site.data?.model;
  const held = model && !model.site.routed_elsewhere ? model.site.name : '';
  const asked = params.get('port');
  const settled = !!network.data && (!!site.data || !!site.error);
  const port =
    asked === null || !settled
      ? undefined
      : network.data!.links?.find((link) => link.kind === 'port' && link.name === asked)?.mac;
  if (port && held && sitePage) return <Navigate to={sitePage(port)} replace />;
  const opened = editing || (!!port && !held);
  const close = () => {
    setEditing(false);
    if (asked !== null) {
      params.delete('port');
      setParams(params, { replace: true });
    }
  };
  return (
    <div className="flex flex-col gap-6">
      {network.data?.pending ? (
        <Trial state={network.data} />
      ) : (
        network.error && <Failure error={network.error} />
      )}
      <Headed
        icon={NetworkIcon}
        heading={t('machine.network.machine')}
        action={
          <Button
            disabled={!network.data || !!network.data.pending || !!held}
            onClick={() => setEditing(true)}
          >
            {t('machine.network.change')}
          </Button>
        }
      >
        <Loaded query={network}>
          {(state) => (
            <Summary
              state={state}
              site={
                held &&
                (sitePage ? (
                  <Link to={sitePage()} className="font-medium text-link hover:underline">
                    {held}
                  </Link>
                ) : (
                  held
                ))
              }
            />
          )}
        </Loaded>
      </Headed>
      <Carrier />
      <Pair />
      {opened && network.data && <NetworkForm state={network.data} port={port} onClose={close} />}
    </div>
  );
}

/** Each wired port's losses of carrier over the days the machine keeps, hour by hour. */
function Carrier() {
  const { t } = useI18n();
  const format = useFormats();
  const history = useCarrier();
  const links = useNetwork().data?.links ?? [];
  const title = (port: CarrierPort) => {
    const link = links.find((each) => each.mac === port.mac);
    return link ? shown(link) : port.port;
  };
  const heading = t('machine.network.losses');
  if (unsupported(history.error))
    return (
      <Headed icon={Activity} heading={heading}>
        <p role="alert" className="text-sm text-danger">
          {t('machine.network.lossesOutdated')}
        </p>
      </Headed>
    );
  return (
    <Headed icon={Activity} heading={heading}>
      <Loaded query={history}>
        {(data) =>
          data.ports.length === 0 ? (
            <p className="text-sm text-muted">
              {t('machine.network.noLosses').replace('{days}', format.number(data.kept_days))}
            </p>
          ) : (
            <div className="flex flex-col gap-4">
              {data.ports.map((port) => (
                <section key={port.mac || port.port} aria-label={title(port)} className={card}>
                  <h3 className="text-sm font-semibold">{title(port)}</h3>
                  <Facts>
                    <Fact label="machine.network.lossCount">{format.number(port.losses)}</Fact>
                    <Fact label="machine.network.downSeconds">
                      {format.number(port.down_seconds)} s
                    </Fact>
                    <Fact label="machine.network.lastLoss">
                      {format.date(port.last.at)}
                      {port.last.back
                        ? ` → ${format.date(port.last.back)}`
                        : ` · ${t('machine.network.stillOut')}`}
                    </Fact>
                  </Facts>
                  <div className="max-h-72 overflow-auto">
                    <table className={table}>
                      <thead>
                        <tr>
                          <th>{t('machine.network.hour')}</th>
                          <th>{t('machine.network.lossCount')}</th>
                          <th>{t('machine.network.downSeconds')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...port.hours].reverse().map((hour) => (
                          <tr key={hour.at}>
                            <td>{format.date(hour.at)}</td>
                            <td className="tabular-nums">{format.number(hour.losses)}</td>
                            <td className="tabular-nums">{format.number(hour.down_seconds)} s</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              ))}
            </div>
          )
        }
      </Loaded>
    </Headed>
  );
}

function useCountdown(deadline: string): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return Math.max(0, Math.ceil((Date.parse(deadline) - now) / 1000));
}

function Trial({ state }: { state: NetworkState }) {
  const { t } = useI18n();
  const pending = state.pending!;
  const left = useCountdown(pending.deadline);
  const confirm = useMachineWrite((api) => api.send('POST', '/v1/network/confirm'));
  const revert = useMachineWrite((api) => api.send('POST', '/v1/network/revert'));
  const busy = confirm.isPending || revert.isPending;
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  const here = !pending.reach || window.location.hostname === pending.reach;
  return (
    <section role="status" aria-label={t('machine.network.trial')} className={card}>
      <h2 className="text-base font-semibold">{t('machine.network.trial')}</h2>
      <p className="text-sm">{t('machine.network.trialText').replace('{time}', clock)}</p>
      {!here && (
        <p className="text-sm">
          {t('machine.network.reach')}{' '}
          <a
            href={`https://${pending.reach}/network`}
            className="font-medium text-link hover:underline"
          >
            {pending.reach}
          </a>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button tone="primary" disabled={busy} onClick={() => confirm.mutate(undefined)}>
          {t('machine.network.confirm')}
        </Button>
        <Button disabled={busy} onClick={() => revert.mutate(undefined)}>
          {t('machine.network.revert')}
        </Button>
      </div>
      <Failure error={confirm.error ?? revert.error} />
    </section>
  );
}

function useAddressText() {
  const { t } = useI18n();
  return (address: NetworkAddress) =>
    address.mode === 'static'
      ? [address.address, address.gateway && `→ ${address.gateway}`].filter(Boolean).join(' ')
      : t(`machine.network.mode.${address.mode as AddressMode}`);
}

function Summary({ state, site }: { state: NetworkState; site: ReactNode }) {
  const { t } = useI18n();
  const addressText = useAddressText();
  const { config } = state;
  const links = state.links ?? [];
  const named = (mac: string) => {
    const link = links.find((each) => each.mac === mac);
    return link ? shown(link) : mac;
  };
  const guestPorts = config.guest_ports ?? [];
  const vlans = config.vlans ?? [];
  return (
    <>
      <Facts>
        {site && <Fact label="machine.network.site">{site}</Fact>}
        <Fact label="machine.network.uplink">
          {config.uplink ? named(config.uplink) : t('machine.network.everyPort')}
        </Fact>
        <Fact label="machine.network.address">
          <span className={config.address.mode === 'static' ? 'font-mono text-xs' : undefined}>
            {addressText(config.address)}
          </span>
        </Fact>
        {config.address.mode === 'static' && !!config.address.dns?.length && (
          <Fact label="machine.network.dns">
            <span className="font-mono text-xs">{config.address.dns.join(', ')}</span>
          </Fact>
        )}
        <Fact label="machine.network.bridge">{config.bridge ? 'br0' : t('machine.no')}</Fact>
        <Fact label="machine.network.vlans">
          {vlans.length
            ? vlans
                .map(
                  (vlan) =>
                    `${vlan.id}${vlan.bridge ? ` (br${vlan.id})` : ''}: ${addressText(vlan.address)}`,
                )
                .join(' · ')
            : '—'}
        </Fact>
        <Fact label="machine.network.guestPorts">
          {guestPorts.length ? guestPorts.map(named).join(', ') : '—'}
        </Fact>
      </Facts>
      <Interfaces network={state} />
    </>
  );
}

export interface AddressDraft {
  mode: AddressMode;
  address: string;
  gateway: string;
  dns: string;
}

export const drafted = (address: NetworkAddress): AddressDraft => ({
  mode: address.mode as AddressMode,
  address: address.address ?? '',
  gateway: address.gateway ?? '',
  dns: (address.dns ?? []).join(', '),
});

function addressOf(draft: AddressDraft, machine: boolean): NetworkAddress {
  if (draft.mode !== 'static') return { mode: draft.mode };
  const dns = draft.dns
    .split(/[\s,]+/)
    .map((each) => each.trim())
    .filter(Boolean);
  return {
    mode: 'static',
    address: draft.address.trim(),
    ...(machine && draft.gateway.trim() && { gateway: draft.gateway.trim() }),
    ...(machine && dns.length > 0 && { dns }),
  };
}

const VLAN_ID = /^\d+$/;
const validVlan = (id: string) => VLAN_ID.test(id) && Number(id) >= 1 && Number(id) <= 4094;

function NetworkForm({
  state,
  port,
  onClose,
}: {
  state: NetworkState;
  /** The port the change starts with as the machine's. */
  port?: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const ports = (state.links ?? []).filter((link) => link.kind === 'port');
  const [uplink, setUplink] = useState(port ?? state.config.uplink);
  const [address, setAddress] = useState(() => drafted(state.config.address));
  const [bridge, setBridge] = useState(state.config.bridge);
  const [vlans, setVlans] = useState(() =>
    (state.config.vlans ?? []).map((vlan) => ({
      id: String(vlan.id),
      bridge: vlan.bridge,
      address: drafted(vlan.address),
    })),
  );
  const [guestPorts, setGuestPorts] = useState(state.config.guest_ports ?? []);
  const change = useMachineWrite(
    (api, config: NetworkConfig) => api.send('PUT', '/v1/network', config),
    onClose,
  );
  const held = { uplink, address, bridge, vlans, guestPorts };
  const [opened] = useState({ ...held, uplink: state.config.uplink });
  const ids = vlans.map((vlan) => vlan.id);
  const valid =
    vlans.every((vlan) => validVlan(vlan.id)) &&
    new Set(ids).size === ids.length &&
    (address.mode !== 'static' || address.address.trim() !== '') &&
    vlans.every((vlan) => vlan.address.mode !== 'static' || vlan.address.address.trim() !== '');

  const bridged = uplink !== '' && bridge;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    change.mutate({
      uplink,
      bridge: bridged,
      address: addressOf(address, true),
      vlans:
        uplink === ''
          ? []
          : vlans.map((vlan) => ({
              id: Number(vlan.id),
              bridge: !bridged && vlan.bridge,
              address: addressOf(vlan.address, false),
            })),
      guest_ports: guestPorts.filter((mac) => mac !== uplink),
    });
  };

  const portLabel = (link: NetworkLink) =>
    `${shown(link)} (${link.mac})${link.carrier ? '' : ` · ${t('machine.network.noCarrier')}`}`;

  return (
    <Modal wide heading={t('machine.network.change')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Picker
          label={t('machine.network.uplink')}
          value={uplink}
          options={[
            ['', t('machine.network.everyPort')] as const,
            ...ports.map((link) => [link.mac, portLabel(link)] as const),
          ]}
          onChange={setUplink}
        />
        <AddressFields
          draft={address}
          set={setAddress}
          modes={['dhcp', 'static']}
          machine
          label={t('machine.network.address')}
        />
        <Check
          label={t('machine.network.bridge')}
          checked={uplink !== '' && bridge}
          disabled={uplink === ''}
          onChange={setBridge}
        />
        <fieldset className="flex flex-col gap-2" disabled={uplink === ''}>
          <legend className="mb-1 text-sm font-medium">{t('machine.network.vlans')}</legend>
          {vlans.map((vlan, index) => {
            const set = (next: Partial<(typeof vlans)[number]>) =>
              setVlans(vlans.map((each, at) => (at === index ? { ...each, ...next } : each)));
            return (
              <div
                key={index}
                className="flex flex-wrap items-end gap-2 rounded border border-line p-2"
              >
                <div className="w-24">
                  <Labelled label={t('machine.network.vlan')}>
                    {(id) => (
                      <Input
                        id={id}
                        value={vlan.id}
                        inputMode="numeric"
                        onChange={(event) => set({ id: event.target.value })}
                        aria-invalid={vlan.id !== '' && !validVlan(vlan.id)}
                      />
                    )}
                  </Labelled>
                </div>
                <div className="min-w-64 flex-1">
                  <AddressFields
                    draft={vlan.address}
                    set={(next) => set({ address: next })}
                    modes={['none', 'dhcp', 'static']}
                    label={t('machine.network.address')}
                  />
                </div>
                <Check
                  className="pb-2"
                  label={t('machine.network.vlanBridge')}
                  checked={!bridged && vlan.bridge}
                  disabled={bridged}
                  onChange={(checked) => set({ bridge: checked })}
                />
                <IconButton
                  label={t('machine.network.vlanRemove')}
                  onClick={() => setVlans(vlans.filter((_, at) => at !== index))}
                >
                  <Trash2 size={16} aria-hidden />
                </IconButton>
              </div>
            );
          })}
          <div>
            <Button
              onClick={() =>
                setVlans([...vlans, { id: '', bridge: true, address: drafted({ mode: 'none' }) }])
              }
            >
              {t('machine.network.vlanAdd')}
            </Button>
          </div>
        </fieldset>
        {ports.some((link) => link.mac !== uplink) && (
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-sm font-medium">{t('machine.network.guestPorts')}</legend>
            {ports
              .filter((link) => link.mac !== uplink)
              .map((link) => (
                <Check
                  key={link.mac}
                  label={portLabel(link)}
                  checked={guestPorts.includes(link.mac)}
                  onChange={(checked) =>
                    setGuestPorts(
                      checked
                        ? [...guestPorts, link.mac]
                        : guestPorts.filter((mac) => mac !== link.mac),
                    )
                  }
                />
              ))}
          </fieldset>
        )}
        <Failure error={change.error} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <Button
            tone="primary"
            type="submit"
            disabled={!valid || same(held, opened) || change.isPending}
          >
            {t('machine.network.apply')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** An address's mode and, for a static one, its fields; `machine` adds gateway and DNS. */
export function AddressFields({
  draft,
  set,
  modes,
  machine,
  label,
  modeLabel,
}: {
  draft: AddressDraft;
  set: (draft: AddressDraft) => void;
  modes: AddressDraft['mode'][];
  machine?: boolean;
  label: string;
  modeLabel?: (mode: AddressDraft['mode']) => string;
}) {
  const { t } = useI18n();
  const text = (name: string, value: string, key: keyof AddressDraft, placeholder: string) => (
    <Labelled label={name}>
      {(id) => (
        <Input
          id={id}
          value={value}
          placeholder={placeholder}
          onChange={(event) => set({ ...draft, [key]: event.target.value })}
          spellCheck={false}
          autoComplete="off"
          className="font-mono"
        />
      )}
    </Labelled>
  );
  return (
    <div className="flex flex-col gap-2">
      <Picker
        label={label}
        value={draft.mode}
        options={modes.map(
          (mode) => [mode, modeLabel?.(mode) ?? t(`machine.network.mode.${mode}`)] as const,
        )}
        onChange={(mode) => set({ ...draft, mode })}
      />
      {draft.mode === 'static' && (
        <div className={`grid gap-2 ${machine ? 'sm:grid-cols-3' : ''}`}>
          {text(t('machine.network.cidr'), draft.address, 'address', '192.0.2.20/24')}
          {machine && text(t('machine.network.gateway'), draft.gateway, 'gateway', '192.0.2.1')}
          {machine && text(t('machine.network.dns'), draft.dns, 'dns', '192.0.2.1, 9.9.9.9')}
        </div>
      )}
    </div>
  );
}
