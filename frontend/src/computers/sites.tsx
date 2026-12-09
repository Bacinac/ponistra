import { useQueries, useQuery } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { NavLink, useNavigate, useParams } from 'react-router';
import { ApiError } from '../api';
import { ChoiceList, useChoice, type RowAction } from '../choice';
import { ChipsField, ConfirmDialog, Labelled, Modal, NumberField, Picker } from '../dialogs';
import { Headed, inline, inlineField } from '../headed';
import { isMessageKey, useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import type { NetworkState } from '../machines/api';
import { Tabs, type Tab } from '../machines/Tabs';
import { ActionsMenu, MenuItem } from '../menu';
import { button, field, primaryButton, sideRow } from '../styles';
import {
  computerApi,
  refusalText,
  useConnectorRemoved,
  useConnectorSaved,
  useSiteRemoved,
  useSiteSaved,
  useSites,
  type Site,
  type SiteConnector,
  type SiteDevice,
  type SiteDoc,
  type SiteFloating,
  type SiteForward,
  type SiteMachine,
  type SitePort,
  type SiteRecord,
  type SiteSegment,
  type SiteTunnel,
  type SiteService,
  type SiteWitness,
  type Sites,
  type SiteMapView as MapView,
} from './data';
import { SiteMapView } from './siteMap';

const NEW: SiteDoc = {
  name: '',
  domain: 'home.arpa',
  zone: '',
  email: '',
  tunnel: null,
  ipv6: false,
  routed_elsewhere: false,
  machines: [],
  ports: [],
  segments: [],
  devices: [],
  names: [],
  blocked: [],
  services: [],
  forwards: [],
  floating: [],
  witnesses: [],
};

/** The sites' networks (N2), each one document every machine of the site makes its network of. */
export function SiteList() {
  const { t } = useI18n();
  const listed = useSites();
  const removed = useSiteRemoved();
  const choice = useChoice(listed.data?.sites.map((site) => site.id) ?? []);
  const [removing, setRemoving] = useState<Site[] | null>(null);
  if (listed.error) return <Refusal error={listed.error} />;
  if (!listed.data) return <p className="text-sm text-muted">{t('computers.loading')}</p>;
  const actions = (on: Site[]): RowAction[] => [
    {
      icon: Trash2,
      label: t('sites.remove'),
      disabled: removed.isPending,
      onSelect: () => setRemoving(on),
    },
  ];
  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <Headed
        heading={t('sites.title')}
        action={
          <NavLink to="/computers/sites/new" className={button}>
            <Plus size={16} aria-hidden />
            {t('sites.add')}
          </NavLink>
        }
      >
        <ChoiceList
          items={listed.data.sites}
          idOf={(site) => site.id}
          choice={choice}
          label={t('sites.title')}
          rowClass="rounded"
          actions={actions}
          onRemove={setRemoving}
        >
          {(site, { opener }) => (
            <NavLink {...opener} to={`/computers/sites/${site.id}`} className={`${sideRow} flex-1`}>
              <span className="flex-1 truncate">{site.name}</span>
              <span className="truncate text-xs text-muted">{site.domain}</span>
            </NavLink>
          )}
        </ChoiceList>
        {removed.error && <Refusal error={removed.error} />}
      </Headed>
      {removing && (
        <ConfirmDialog
          heading={t('sites.remove')}
          confirmLabel={t('sites.remove')}
          onClose={() => setRemoving(null)}
          onConfirm={() =>
            void Promise.all(removing.map((site) => removed.mutateAsync(site.id))).then(() =>
              choice.choose([]),
            )
          }
        >
          {removing.map((site) => site.name).join(', ')}
        </ConfirmDialog>
      )}
    </div>
  );
}

export function SiteView() {
  const { site } = useParams();
  const { t } = useI18n();
  const listed = useSites();
  if (listed.error) return <Refusal error={listed.error} />;
  if (!listed.data) return <p className="text-sm text-muted">{t('computers.loading')}</p>;
  const found = listed.data.sites.find((each) => String(each.id) === site);
  if (site !== 'new' && !found)
    return <p className="text-sm text-muted">{t('computers.error.not_found')}</p>;
  return <Editor key={found?.id ?? 'new'} site={found} computers={listed.data.computers} />;
}

function Refusal({ error }: { error: Error }) {
  const { t } = useI18n();
  const at = error instanceof ApiError ? error.detail : undefined;
  return (
    <p role="alert" className="text-sm text-danger">
      {refusalText(error, t)}
      {at ? ` (${at})` : ''}
    </p>
  );
}

function documentOf(site: Site | undefined): SiteDoc {
  if (!site) return NEW;
  const { id: _id, revision: _revision, changed_at: _changed, ...doc } = site;
  return doc;
}

function Editor({ site, computers }: { site: Site | undefined; computers: Sites['computers'] }) {
  const { t, formatNumber, formatDate } = useI18n();
  const navigate = useNavigate();
  const saved = useSiteSaved(site?.id);
  const stored = documentOf(site);
  const [draft, setDraft] = useState(stored);
  const [base, setBase] = useState(site?.revision);
  // A change saved elsewhere replaces a draft nobody has touched.
  const [seen, setSeen] = useState(stored);
  const [mapSegment, setMapSegment] = useState('');
  const [mapView, setMapView] = useState<MapView>('physical');
  const [opened, setOpened] = useState<{ device?: SiteDevice; seed?: SiteDevice } | null>(null);
  if (site?.revision !== base) {
    setBase(site?.revision);
    if (JSON.stringify(draft) === JSON.stringify(seen)) setDraft(stored);
    setSeen(stored);
  }
  const changed = !site || JSON.stringify(draft) !== JSON.stringify(stored);
  const taken = [...clashes(draft)];
  const set = (change: Partial<SiteDoc>) => setDraft((given) => ({ ...given, ...change }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    saved.mutate(draft, {
      onSuccess: (answer) => {
        setDraft(documentOf(answer.site));
        if (!site) void navigate(`/computers/sites/${answer.site.id}`, { replace: true });
      },
    });
  };
  const nameOf = (id: string) => computers.find((each) => each.id === id)?.name ?? id;
  return (
    <div className="flex flex-col gap-8">
      <form onSubmit={submit} aria-label={t('sites.one')} className="max-w-3xl">
        <Headed
          heading={site ? site.name : t('sites.add')}
          action={
            <button
              type="submit"
              className={primaryButton}
              disabled={!changed || saved.isPending || taken.length > 0}
            >
              {t('sites.save')}
            </button>
          }
        >
          {site && (
            <p className="text-xs text-muted">
              {t('sites.revision')} {formatNumber(site.revision)} · {formatDate(site.changed_at)}
            </p>
          )}
          {taken.length > 0 && (
            <p role="alert" className="text-sm text-danger">
              {t('sites.addressTaken')}: {taken.join(', ')}
            </p>
          )}
          {saved.error && <Refusal error={saved.error} />}
          {saved.data && saved.data.unpointed.length > 0 && (
            <div role="alert" className="text-sm text-danger">
              <p>{t('sites.unpointed')}</p>
              <ul>
                {saved.data.unpointed.map((each) => (
                  <li key={each.name}>
                    {each.name}:{' '}
                    {each.error === 'elsewhere' ? t('sites.unpointed.elsewhere') : each.error}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {saved.data && saved.data.refused.length > 0 && (
            <div role="alert" className="text-sm text-danger">
              <p>{t('sites.refused')}</p>
              <ul>
                {saved.data.refused.map((each) => (
                  <li key={each.computer}>
                    {each.name}: {each.error}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Headed>
      </form>
      <Tabs
        label={t('sites.one')}
        tabs={narrow([
          {
            id: 'network',
            label: t('sites.tab.network'),
            content: () => (
              <>
                <div className={inline}>
                  <Text
                    label={t('sites.name')}
                    value={draft.name}
                    onChange={(name) => set({ name })}
                  />
                </div>
                <Check
                  label={t('sites.ipv6')}
                  checked={draft.ipv6}
                  onChange={(ipv6) => set({ ipv6 })}
                />
                <Segments draft={draft} set={set} nameOf={nameOf} />
                {site && <Connectors site={site} />}
              </>
            ),
          },
          {
            id: 'devices',
            label: `${t('sites.tab.devices')} ${formatNumber(draft.devices.length)}`,
            content: () => <Devices draft={draft} set={set} />,
          },
          {
            id: 'publishing',
            label: `${t('sites.tab.publishing')} ${formatNumber(draft.services.length + draft.forwards.length)}`,
            content: () => (
              <>
                <div className={inline}>
                  <Text
                    label={t('sites.zone')}
                    value={draft.zone}
                    onChange={(zone) => set({ zone })}
                  />
                  <Text
                    label={t('sites.email')}
                    value={draft.email}
                    onChange={(email) => set({ email })}
                  />
                </div>
                <Tunnel draft={draft} set={set} />
                <Services draft={draft} set={set} />
                <Forwards draft={draft} set={set} />
              </>
            ),
          },
          {
            id: 'dns',
            label: t('sites.tab.dns'),
            content: () => (
              <>
                <div className={inline}>
                  <Text
                    label={t('sites.domain')}
                    value={draft.domain}
                    onChange={(domain) => set({ domain })}
                  />
                </div>
                <Records draft={draft} set={set} />
                <Headed heading={t('sites.blocked')}>
                  <textarea
                    aria-label={t('sites.blocked')}
                    value={draft.blocked.join('\n')}
                    onChange={(event) =>
                      set({ blocked: event.target.value ? event.target.value.split('\n') : [] })
                    }
                    onBlur={() =>
                      set({ blocked: draft.blocked.map((each) => each.trim()).filter(Boolean) })
                    }
                    rows={Math.min(Math.max(draft.blocked.length + 1, 2), 12)}
                    className={`${field} font-mono text-sm`}
                  />
                </Headed>
              </>
            ),
          },
          {
            id: 'failover',
            label: t('sites.tab.failover'),
            content: () => (
              <>
                <Check
                  label={t('sites.routedElsewhere')}
                  checked={draft.routed_elsewhere}
                  onChange={(routed_elsewhere) => set({ routed_elsewhere })}
                />
                <Machines draft={draft} set={set} computers={computers} nameOf={nameOf} />
                <Ports draft={draft} set={set} nameOf={nameOf} />
                <Floating draft={draft} set={set} />
                <Witnesses draft={draft} set={set} />
              </>
            ),
          },
          ...(site
            ? [
                {
                  id: 'map',
                  label: t('sites.tab.map'),
                  content: () => (
                    <div className="flex flex-col gap-3">
                      <div className={inline}>
                        {site.connectors.length > 0 && (
                          <Picker
                            label={t('sites.map.view')}
                            value={mapView}
                            options={[
                              ['physical', t('sites.map.physical')],
                              ['logical', t('sites.map.logical')],
                            ]}
                            onChange={(value) => setMapView(value as MapView)}
                          />
                        )}
                        <Picker
                          label={t('sites.segment')}
                          value={mapSegment}
                          options={[['', t('sites.allSegments')], ...segmentChoices(draft)]}
                          onChange={setMapSegment}
                        />
                      </div>
                      <SiteMapView
                        site={site.id}
                        segment={mapSegment}
                        view={site.connectors.length > 0 ? mapView : 'logical'}
                        onDevice={(mac) =>
                          setOpened({ device: draft.devices.find((each) => each.mac === mac) })
                        }
                        onStranger={(node) =>
                          setOpened({
                            seed: {
                              name: node.name,
                              mac: node.mac ?? '',
                              segment: node.segment ?? '',
                              address: '',
                              everywhere: false,
                            },
                          })
                        }
                      />
                    </div>
                  ),
                },
              ]
            : []),
        ])}
      />
      {opened && (
        <DeviceDialog
          draft={draft}
          set={set}
          device={opened.device}
          seed={opened.seed}
          onClose={() => setOpened(null)}
        />
      )}
    </div>
  );
}

/** Every tab as narrow as a form but the map, which takes the page's width. */
const narrow = (tabs: Tab[]): Tab[] =>
  tabs.map((tab) =>
    tab.id === 'map'
      ? tab
      : {
          ...tab,
          content: () => <div className="flex max-w-3xl flex-col gap-4">{tab.content()}</div>,
        },
  );

const VENDORS = [['unifi', 'UniFi']] as const;

function problemText(code: string, t: (key: MessageKey) => string) {
  const key = `sites.error.${code}`;
  return isMessageKey(key) ? t(key) : code;
}

/** The systems the site's switches and access points are managed with, each saved at once. */
function Connectors({ site }: { site: Site }) {
  const { t } = useI18n();
  const [edited, setEdited] = useState<{ connector?: SiteConnector } | null>(null);
  const [removing, setRemoving] = useState<SiteConnector | null>(null);
  const removed = useConnectorRemoved(site.id);
  const choice = useChoice(site.connectors.map((each) => String(each.id)));
  const actions = (on: SiteConnector[]): RowAction[] => [
    {
      icon: Pencil,
      label: t('sites.edit'),
      disabled: on.length !== 1,
      onSelect: () => setEdited({ connector: on[0] }),
    },
    {
      icon: Trash2,
      label: t('sites.delete'),
      disabled: on.length !== 1,
      onSelect: () => setRemoving(on[0]),
    },
  ];
  return (
    <Headed
      heading={t('sites.connectors')}
      action={
        <button type="button" className={button} onClick={() => setEdited({})}>
          <Plus size={16} aria-hidden />
          {t('sites.connector.add')}
        </button>
      }
    >
      {site.connectors.length > 0 && (
        <ChoiceList
          items={site.connectors}
          idOf={(each) => String(each.id)}
          choice={choice}
          label={t('sites.connectors')}
          rowClass="rounded"
          actions={actions}
        >
          {(connector, { opener }) => (
            <button
              type="button"
              {...opener}
              onClick={(event) => {
                opener.onClick(event);
                if (!event.defaultPrevented) setEdited({ connector });
              }}
              className={`${sideRow} flex-1 text-left`}
            >
              <span className="truncate">
                {VENDORS.find(([vendor]) => vendor === connector.vendor)?.[1]}
              </span>
              <span className="min-w-0 flex-1 truncate text-muted">
                {[connector.address, connector.version].filter(Boolean).join(' · ')}
              </span>
              {(connector.error || connector.lost) && (
                <span className="truncate text-danger">
                  {problemText(connector.lost ? 'connector_secret_lost' : connector.error, t)}
                </span>
              )}
            </button>
          )}
        </ChoiceList>
      )}
      {edited && (
        <ConnectorDialog
          site={site.id}
          connector={edited.connector}
          onClose={() => setEdited(null)}
        />
      )}
      {removing && (
        <ConfirmDialog
          heading={t('sites.connector.remove')}
          confirmLabel={t('sites.delete')}
          onConfirm={() => removed.mutate(removing.id, { onSuccess: () => setRemoving(null) })}
          onClose={() => setRemoving(null)}
        >
          {removing.address}
        </ConfirmDialog>
      )}
    </Headed>
  );
}

function ConnectorDialog({
  site,
  connector,
  onClose,
}: {
  site: number;
  connector: SiteConnector | undefined;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const saved = useConnectorSaved(site, connector?.id);
  const [vendor, setVendor] = useState<SiteConnector['vendor']>(connector?.vendor ?? 'unifi');
  const [address, setAddress] = useState(connector?.address ?? '');
  const [secret, setSecret] = useState<string | null>(null);
  const [chosen, setChosen] = useState('');
  const refusal = saved.error instanceof ApiError ? saved.error : null;
  const offered: { id: string; name: string }[] =
    refusal?.code === 'connector_sites' && refusal.detail ? JSON.parse(refusal.detail) : [];
  const kept = connector && !connector.lost && address === connector.address;
  return (
    <Modal heading={t(connector ? 'sites.connector' : 'sites.connector.add')} onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          saved.mutate(
            { vendor, address, secret: secret ?? '', site: chosen },
            { onSuccess: onClose },
          );
        }}
      >
        {!connector && (
          <Picker
            label={t('sites.connector.vendor')}
            value={vendor}
            options={VENDORS}
            onChange={setVendor}
          />
        )}
        <Text label={t('sites.connector.address')} value={address} onChange={setAddress} />
        <Text
          label={t('sites.connector.secret')}
          value={secret ?? (kept ? '••••••••' : '')}
          secret
          onChange={setSecret}
        />
        {offered.length > 0 && (
          <Picker
            label={t('sites.connector.site')}
            value={chosen}
            options={[['', ''], ...offered.map((each) => [each.id, each.name] as const)]}
            onChange={setChosen}
          />
        )}
        {saved.error && !(offered.length > 0 && !chosen) && (
          <p role="alert" className="text-sm text-danger">
            {refusalText(saved.error, t)}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className={button} onClick={onClose}>
            {t('tree.cancel')}
          </button>
          <button
            type="submit"
            className={primaryButton}
            disabled={saved.isPending || !address || !(secret || kept)}
          >
            {t('sites.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Tunnel({ draft, set }: Part) {
  const { t } = useI18n();
  const tunnel = draft.tunnel ?? { account_tag: '', tunnel_id: '' };
  const change = (part: Partial<SiteTunnel>) => {
    const next = { ...tunnel, ...part };
    set({
      tunnel:
        next.account_tag || next.tunnel_id || next.tunnel_secret
          ? { ...next, secret: part.tunnel_secret ? undefined : next.secret }
          : null,
    });
  };
  return (
    <Headed heading={t('sites.tunnel')}>
      <div className={inline}>
        <Text
          label={t('sites.tunnel.account')}
          value={tunnel.account_tag}
          onChange={(account_tag) => change({ account_tag })}
        />
        <Text
          label={t('sites.tunnel.id')}
          value={tunnel.tunnel_id}
          onChange={(tunnel_id) => change({ tunnel_id })}
        />
        <Text
          label={t('sites.tunnel.secret')}
          value={tunnel.tunnel_secret ?? (tunnel.secret ? '••••••••' : '')}
          secret
          onChange={(tunnel_secret) => change({ tunnel_secret })}
        />
      </div>
    </Headed>
  );
}

function Text({
  label,
  value,
  onChange,
  options,
  secret,
  invalid,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Marked as not taken as it stands. */
  invalid?: boolean;
  /** What the field offers while typed into, each a value and what it is. */
  options?: readonly (readonly [string, string])[];
  /** A value never shown again: a kept one stands as a word, and typing replaces it. */
  secret?: boolean;
}) {
  const list = useId();
  return (
    <label className={inlineField}>
      <span className="text-muted">{label}</span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onFocus={secret ? (event) => event.target.select() : undefined}
        type={secret ? 'password' : undefined}
        list={options ? list : undefined}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={invalid || undefined}
        className={`${field} aria-invalid:border-danger aria-invalid:text-danger`}
      />
      {options && (
        <datalist id={list}>
          {options.map(([option, text]) => (
            <option key={option} value={option}>
              {text}
            </option>
          ))}
        </datalist>
      )}
    </label>
  );
}

function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}

/** What an item's dialog holds while edited: every value as typed. */
type Values = Record<string, string | boolean>;

type Input = { key: string; label: string; invalid?: boolean } & (
  | { kind: 'text'; options?: readonly (readonly [string, string])[] }
  | { kind: 'check' }
  | { kind: 'choice'; options: readonly (readonly [string, string])[] }
  | { kind: 'mac'; computer: string }
  | { kind: 'number'; min: number; max: number }
  /** An address inside `subnet`: its network part fixed, the host part written or offered. */
  | { kind: 'host'; subnet: string; offered: string[] }
  /** Several values as chips, comma separated in the values. */
  | {
      kind: 'chips';
      options: readonly (readonly [string, string])[];
      valid: (value: string) => boolean;
    }
);

interface Kind<T> {
  title: MessageKey;
  add: MessageKey;
  /** The fields shown for the values as they stand, a group of them sharing one row. */
  inputs: (values: Values) => (Input | Input[])[];
  /** The values once `key` changed, defaults filled in where a field is still empty. */
  filled?: (values: Values, key: string) => Values;
  blank: () => Values;
  open: (item: T) => Values;
  close: (values: Values) => T;
  /** What the row shows: what the item is, and what it holds. */
  row: (item: T) => [string, string];
}

const keys = new WeakMap<object, number>();
let last = 0;
function keyOf(item: object) {
  let key = keys.get(item);
  if (key === undefined) keys.set(item, (key = ++last));
  return key;
}

const words = (text: string) => text.split(/[\s,]+/).filter(Boolean);
const number = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : text.trim());
const text = (values: Values, key: string) => String(values[key] ?? '').trim();
const joined = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ');

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const ipv4 = (text: string) => IPV4.test(text);
const ipv6 = (text: string) => /^[0-9a-f:.]+$/i.test(text) && text.includes(':');
const hostname = (text: string) =>
  /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(text);
const toNumber = (address: string) =>
  address.split('.').reduce((sum, octet) => sum * 256 + Number(octet), 0);
const toAddress = (number: number) =>
  [24, 16, 8, 0].map((shift) => Math.floor(number / 2 ** shift) % 256).join('.');

/** An IPv4 subnet written as `address/prefix`: its first address and its size. */
function network(subnet: string): { first: number; size: number; bits: number } | null {
  const [address, prefix] = subnet.split('/');
  const bits = Number(prefix);
  if (!ipv4(address ?? '') || !/^\d+$/.test(prefix ?? '') || bits < 8 || bits > 30) return null;
  const size = 2 ** (32 - bits);
  return { first: Math.floor(toNumber(address) / size) * size, size, bits };
}

/** The subnet's host at `offset` from its first address, while it holds one. */
const hostAt = (subnet: string, offset: number) => {
  const found = network(subnet);
  return found && offset > 0 && offset < found.size - 1 ? toAddress(found.first + offset) : '';
};

const within = (address: string, subnet: string) => {
  const found = network(subnet);
  if (!found || !ipv4(address)) return false;
  const at = toNumber(address) - found.first;
  return at > 0 && at < found.size - 1;
};

const DNS: readonly (readonly [string, string])[] = [
  ['1.1.1.1', 'Cloudflare'],
  ['1.0.0.1', 'Cloudflare'],
  ['8.8.8.8', 'Google'],
  ['8.8.4.4', 'Google'],
  ['9.9.9.9', 'Quad9'],
];
const NTP: readonly (readonly [string, string])[] = [
  ['161.53.78.71', ''],
  ['161.53.78.72', ''],
  ['pool.ntp.org', ''],
];
const anAddress = (value: string) => ipv4(value) || ipv6(value);
const aServer = (value: string) => anAddress(value) || hostname(value);
const LEASES = [3600, 14400, 43200, 86400, 604800];

/** An address in a subnet: the network's part shown fixed, the host's written or offered. */
function Host({
  label,
  subnet,
  value,
  offered,
  invalid,
  onChange,
}: {
  label: string;
  subnet: string;
  value: string;
  offered: string[];
  invalid?: boolean;
  onChange: (value: string) => void;
}) {
  const list = useId();
  const found = network(subnet);
  const fixed = found
    ? toAddress(found.first)
        .split('.')
        .slice(0, Math.floor(found.bits / 8))
    : [];
  const prefix = fixed.length ? `${fixed.join('.')}.` : '';
  const own = prefix && value.startsWith(prefix) ? value.slice(prefix.length) : value;
  return (
    <Labelled label={label}>
      {(id) => (
        <div
          className={`flex items-center rounded border bg-surface pl-2 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-focus ${invalid ? 'border-danger' : 'border-control'} ${found ? '' : 'opacity-60'}`}
        >
          <span className="font-mono text-muted">{prefix}</span>
          <input
            id={id}
            value={own}
            disabled={!found}
            list={list}
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={invalid || undefined}
            onChange={(event) => onChange(event.target.value ? prefix + event.target.value : '')}
            className={`min-w-0 flex-1 bg-transparent py-1.5 pr-2 font-mono outline-none ${invalid ? 'text-danger' : 'text-ink'}`}
          />
          <datalist id={list}>
            {offered.map((each) => (
              <option key={each} value={each.slice(prefix.length)} />
            ))}
          </datalist>
        </div>
      )}
    </Labelled>
  );
}

/** A list of the document: its items, each added and edited in a dialog, into the draft alone. */
function Items<T extends object>({
  kind,
  items,
  change,
  disabled,
  shown,
  filters,
}: {
  kind: Kind<T>;
  items: T[];
  /** Which items the list shows; removing and editing still work on all of them. */
  shown?: (item: T) => boolean;
  filters?: ReactNode;
  /** The list as it now stands; `was` and `now` where one item was edited. */
  change: (items: T[], was?: T, now?: T) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const [edited, setEdited] = useState<{ item?: T } | null>(null);
  const listed = shown ? items.filter(shown) : items;
  const choice = useChoice(listed.map(keyOf));
  const remove = (on: T[]) => {
    choice.choose([]);
    change(items.filter((each) => !on.includes(each)));
  };
  const actions = (on: T[]): RowAction[] => [
    {
      icon: Pencil,
      label: t('sites.edit'),
      disabled: on.length !== 1,
      onSelect: () => setEdited({ item: on[0] }),
    },
    { icon: Trash2, label: t('sites.delete'), onSelect: () => remove(on) },
  ];
  return (
    <Headed
      heading={t(kind.title)}
      action={
        <button type="button" className={button} disabled={disabled} onClick={() => setEdited({})}>
          <Plus size={16} aria-hidden />
          {t(kind.add)}
        </button>
      }
    >
      {filters}
      {listed.length > 0 && (
        <ChoiceList
          items={listed}
          idOf={keyOf}
          choice={choice}
          label={t(kind.title)}
          rowClass="rounded"
          actions={actions}
          onRemove={remove}
        >
          {(item, { opener }) => {
            const [what, holds] = kind.row(item);
            return (
              <button
                type="button"
                {...opener}
                onClick={(event) => {
                  opener.onClick(event);
                  if (!event.defaultPrevented) setEdited({ item });
                }}
                className={`${sideRow} flex-1 text-left`}
              >
                <span className="truncate">{what}</span>
                <span className="min-w-0 flex-1 truncate text-muted">{holds}</span>
              </button>
            );
          }}
        </ChoiceList>
      )}
      {edited && (
        <ItemDialog
          heading={t(edited.item ? kind.title : kind.add)}
          kind={kind}
          item={edited.item}
          onClose={() => setEdited(null)}
          onDone={(now) => {
            const was = edited.item;
            change(
              was ? items.map((each) => (each === was ? now : each)) : [...items, now],
              was,
              now,
            );
            setEdited(null);
          }}
        />
      )}
    </Headed>
  );
}

function ItemDialog<T>({
  heading,
  kind,
  item,
  seed,
  onClose,
  onDone,
}: {
  heading: string;
  kind: Kind<T>;
  item: T | undefined;
  /** What a new item starts from instead of the blank one. */
  seed?: T;
  onClose: () => void;
  onDone: (item: T) => void;
}) {
  const { t } = useI18n();
  const [values, setValues] = useState<Values>(() => {
    const from = item ?? seed;
    return from ? kind.open(from) : kind.blank();
  });
  const set = (key: string, value: string | boolean) =>
    setValues((given) => {
      const now = { ...given, [key]: value };
      return kind.filled ? kind.filled(now, key) : now;
    });
  const invalid = kind
    .inputs(values)
    .flat()
    .some((input) => input.invalid);
  const fieldOf = (input: Input) => {
    const value = String(values[input.key] ?? '');
    const change = (given: string) => set(input.key, given);
    switch (input.kind) {
      case 'check':
        return (
          <div key={input.key} className="py-1.5">
            <Check
              label={input.label}
              checked={values[input.key] === true}
              onChange={(checked) => set(input.key, checked)}
            />
          </div>
        );
      case 'choice':
        return (
          <Picker
            key={input.key}
            label={input.label}
            value={value}
            options={input.options}
            onChange={change}
          />
        );
      case 'mac':
        return (
          <Mac
            key={input.key}
            label={input.label}
            computer={input.computer}
            value={value}
            onChange={change}
          />
        );
      case 'number':
        return (
          <NumberField
            key={input.key}
            label={input.label}
            value={Number(value) || 0}
            min={input.min}
            max={input.max}
            step={1}
            onChange={(number) => change(String(number))}
          />
        );
      case 'host':
        return (
          <Host
            key={input.key}
            label={input.label}
            subnet={input.subnet}
            value={value}
            offered={input.offered}
            invalid={input.invalid}
            onChange={change}
          />
        );
      case 'chips':
        return (
          <ChipsField
            key={input.key}
            label={input.label}
            values={words(value)}
            options={input.options}
            valid={input.valid}
            onChange={(chosen) => change(chosen.join(', '))}
          />
        );
      default:
        return (
          <Text
            key={input.key}
            label={input.label}
            value={value}
            options={input.options}
            invalid={input.invalid}
            onChange={change}
          />
        );
    }
  };
  return (
    <Modal heading={heading} onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onDone(kind.close(values));
        }}
      >
        {kind.inputs(values).map((given) => {
          const row = Array.isArray(given) ? given : [given];
          if (!row.length) return null;
          return row.length === 1 ? (
            fieldOf(row[0])
          ) : (
            <div
              key={row[0].key}
              className="grid items-end gap-3"
              style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}
            >
              {row.map(fieldOf)}
            </div>
          );
        })}
        <div className="flex justify-end gap-2">
          <button type="button" className={button} onClick={onClose}>
            {t('tree.cancel')}
          </button>
          <button type="submit" className={primaryButton} disabled={invalid}>
            {t(item ? 'sites.done' : 'sites.addItem')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** A wired port's address, offered from those the machine says it has while it is linked. */
function Mac({
  label,
  computer,
  value,
  onChange,
}: {
  label: string;
  computer: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const links = useQuery({
    queryKey: ['computers', computer, 'wired'],
    queryFn: () => computerApi(computer, t).get<NetworkState>('/v1/network'),
    enabled: Boolean(computer),
    retry: false,
  });
  const options = (links.data?.links ?? [])
    .filter((link) => link.kind === 'port')
    .map((link) => [link.mac, link.name] as const);
  return <Text label={label} value={value} options={options} onChange={onChange} />;
}

interface Part {
  draft: SiteDoc;
  set: (change: Partial<SiteDoc>) => void;
}

function Machines({
  draft,
  set,
  computers,
  nameOf,
}: Part & { computers: Sites['computers']; nameOf: (id: string) => string }) {
  const { t, formatNumber } = useI18n();
  const free = computers.filter(
    (each) => !draft.machines.some((machine) => machine.computer === each.id),
  );
  const kind: Kind<SiteMachine> = {
    title: 'sites.machines',
    add: 'sites.machine.add',
    inputs: (values) => [
      {
        key: 'computer',
        label: t('sites.machine'),
        kind: 'choice',
        options: computers
          .filter((each) => each.id === values.computer || free.includes(each))
          .map((each) => [each.id, each.name] as const),
      },
      { key: 'priority', label: t('sites.priority'), kind: 'text' },
    ],
    blank: () => ({ computer: free[0]?.id ?? '', priority: '100' }),
    open: (item) => ({ computer: item.computer, priority: String(item.priority) }),
    close: (values) => ({
      computer: text(values, 'computer'),
      priority: number(text(values, 'priority')) as number,
    }),
    row: (item) => [
      nameOf(item.computer),
      `${t('sites.priority')} ${formatNumber(Number(item.priority))}`,
    ],
  };
  return (
    <Items
      kind={kind}
      items={draft.machines}
      disabled={free.length === 0}
      change={(machines) => {
        const held = new Set(machines.map((each) => each.computer));
        set({
          machines,
          ports: draft.ports.filter((port) => held.has(port.computer)),
          segments: draft.segments.map((segment) => ({
            ...segment,
            addresses: Object.fromEntries(
              Object.entries(segment.addresses).filter(([computer]) => held.has(computer)),
            ),
          })),
        });
      }}
    />
  );
}

const ROLES = ['trunk', 'wan', 'access', 'direct', 'guest'] as const;

function Ports({ draft, set, nameOf }: Part & { nameOf: (id: string) => string }) {
  const { t } = useI18n();
  const kind: Kind<SitePort> = {
    title: 'sites.ports',
    add: 'sites.port.add',
    inputs: (values) => [
      {
        key: 'computer',
        label: t('sites.machine'),
        kind: 'choice',
        options: draft.machines.map((each) => [each.computer, nameOf(each.computer)] as const),
      },
      { key: 'mac', label: t('sites.mac'), kind: 'mac', computer: text(values, 'computer') },
      {
        key: 'role',
        label: t('sites.role'),
        kind: 'choice',
        options: ROLES.filter((role) => role !== 'wan' || !draft.routed_elsewhere).map(
          (role) => [role, t(`sites.role.${role}`)] as const,
        ),
      },
      ...(values.role === 'access'
        ? [{ key: 'vlan', label: t('sites.vlan'), kind: 'number', min: 1, max: 4094 } as const]
        : []),
      ...(values.role === 'wan'
        ? [
            {
              key: 'mode',
              label: t('sites.mode'),
              kind: 'choice',
              options: [
                ['dhcp', t('sites.mode.dhcp')],
                ['static', t('sites.mode.static')],
              ],
            } as const,
          ]
        : []),
      ...(values.role === 'direct' || (values.role === 'wan' && values.mode === 'static')
        ? [{ key: 'address', label: t('sites.addressPrefix'), kind: 'text' } as const]
        : []),
      ...(values.role === 'wan' && values.mode === 'static'
        ? [
            { key: 'gateway', label: t('sites.gateway'), kind: 'text' } as const,
            {
              key: 'dns',
              label: t('sites.dns'),
              kind: 'chips',
              options: DNS,
              valid: anAddress,
            } as const,
          ]
        : []),
    ],
    blank: () => ({
      computer: draft.machines[0]?.computer ?? '',
      mac: '',
      role: 'trunk',
      vlan: '0',
      mode: 'dhcp',
      address: '',
      gateway: '',
      dns: '',
    }),
    open: (item) => ({
      computer: item.computer,
      mac: item.mac,
      role: item.role,
      vlan: String(item.vlan ?? 0),
      mode: item.mode ?? 'dhcp',
      address: item.address ?? '',
      gateway: item.gateway ?? '',
      dns: item.dns?.join(', ') ?? '',
    }),
    close: (values) => {
      const port: SitePort = {
        computer: text(values, 'computer'),
        mac: text(values, 'mac').toLowerCase(),
        role: text(values, 'role') as SitePort['role'],
      };
      if (port.role === 'access') port.vlan = number(text(values, 'vlan')) as number;
      if (port.role === 'direct') port.address = text(values, 'address');
      if (port.role === 'wan') {
        port.mode = text(values, 'mode') as SitePort['mode'];
        if (port.mode === 'static') {
          port.address = text(values, 'address');
          port.gateway = text(values, 'gateway');
          port.dns = words(text(values, 'dns'));
        }
      }
      return port;
    },
    row: (item) => [
      `${nameOf(item.computer)} · ${t(`sites.role.${item.role}`)}`,
      joined(item.mac, item.address),
    ],
  };
  return (
    <Items
      kind={kind}
      items={draft.ports}
      disabled={draft.machines.length === 0}
      change={(ports) => set({ ports })}
    />
  );
}

function Segments({ draft, set, nameOf }: Part & { nameOf: (id: string) => string }) {
  const { t, formatNumber } = useI18n();
  const machines = draft.machines.map((each) => each.computer);
  const kind: Kind<SiteSegment> = {
    title: 'sites.segments',
    add: 'sites.segment.add',
    inputs: (values) => {
      const subnet = text(values, 'subnet');
      const host = (key: string, label: string, offsets: number[]): Input => {
        const value = text(values, key);
        return {
          key,
          label,
          kind: 'host',
          subnet,
          offered: offsets.map((each) => hostAt(subnet, each)).filter(Boolean),
          invalid: value !== '' && !within(value, subnet),
        };
      };
      const vlan = Number(text(values, 'vlan')) || 0;
      const lease = Number(text(values, 'lease'));
      return [
        [
          { key: 'name', label: t('sites.name'), kind: 'text' },
          { key: 'vlan', label: t('sites.vlan'), kind: 'number', min: 0, max: 4094 },
        ],
        [
          {
            key: 'subnet',
            label: t('sites.subnet'),
            kind: 'text',
            options: [[`192.168.${vlan || 1}.0/24`, '']],
            invalid: subnet !== '' && !network(subnet),
          },
          host('gateway', t('sites.gateway'), [1]),
        ],
        machines.map((computer) =>
          host(`own:${computer}`, `${t('sites.ownAddress')}: ${nameOf(computer)}`, [252, 253]),
        ),
        [
          {
            key: 'trust',
            label: t('sites.trust'),
            kind: 'choice',
            options: [
              ['all', t('sites.trust.all')],
              ['internet', t('sites.trust.internet')],
            ],
          },
          { key: 'dhcp', label: t('sites.dhcp'), kind: 'check' },
        ],
        ...(values.dhcp
          ? [
              [
                host('from', t('sites.dhcp.from'), [100]),
                host('to', t('sites.dhcp.to'), [200]),
                {
                  key: 'lease',
                  label: t('sites.dhcp.lease'),
                  kind: 'choice',
                  options: [...new Set([...LEASES, lease].filter(Boolean))]
                    .sort((one, other) => one - other)
                    .map(
                      (seconds) =>
                        [
                          String(seconds),
                          seconds % 86400 === 0 && seconds > 86400
                            ? t('sites.dhcp.days').replace('{count}', formatNumber(seconds / 86400))
                            : t('sites.dhcp.hours').replace(
                                '{count}',
                                formatNumber(seconds / 3600),
                              ),
                        ] as const,
                    ),
                } as const,
              ],
              {
                key: 'dns',
                label: t('sites.dns'),
                kind: 'chips',
                options: [
                  ...(text(values, 'gateway')
                    ? [[text(values, 'gateway'), t('sites.gateway')] as const]
                    : []),
                  ...DNS,
                ],
                valid: anAddress,
              } as const,
              {
                key: 'ntp',
                label: t('sites.ntp'),
                kind: 'chips',
                options: NTP,
                valid: aServer,
              } as const,
            ]
          : []),
      ];
    },
    filled: (values, key) => {
      const subnet = text(values, 'subnet');
      if (!network(subnet) || (key !== 'subnet' && key !== 'dhcp')) return values;
      const empty = (field: string, offset: number) =>
        text(values, field) && within(text(values, field), subnet)
          ? {}
          : { [field]: hostAt(subnet, offset) };
      return {
        ...values,
        ...empty('gateway', 1),
        ...Object.assign(
          {},
          ...machines.slice(0, 2).map((computer, at) => empty(`own:${computer}`, 252 + at)),
        ),
        ...(values.dhcp ? { ...empty('from', 100), ...empty('to', 200) } : {}),
      };
    },
    blank: () => {
      const lan = draft.segments.length === 0;
      return {
        name: lan ? 'lan' : '',
        vlan: '0',
        subnet: '',
        gateway: '',
        trust: lan ? 'all' : 'internet',
        dhcp: false,
        from: '',
        to: '',
        lease: '43200',
        dns: '',
        ntp: '',
      };
    },
    open: (item) => ({
      name: item.name,
      vlan: String(item.vlan),
      subnet: item.subnet,
      gateway: item.gateway,
      ...Object.fromEntries(
        Object.entries(item.addresses).map(([computer, address]) => [`own:${computer}`, address]),
      ),
      trust: item.trust,
      dhcp: item.dhcp !== null,
      from: item.dhcp?.from ?? '',
      to: item.dhcp?.to ?? '',
      lease: String(item.dhcp?.lease_time ?? 43200),
      dns: item.dhcp?.dns.join(', ') ?? '',
      ntp: item.dhcp?.ntp.join(', ') ?? '',
    }),
    close: (values) => ({
      name: text(values, 'name'),
      vlan: Number(text(values, 'vlan')) || 0,
      subnet: text(values, 'subnet'),
      gateway: text(values, 'gateway'),
      addresses: Object.fromEntries(
        machines
          .map((computer) => [computer, text(values, `own:${computer}`)] as const)
          .filter(([, address]) => address),
      ),
      trust: text(values, 'trust') as SiteSegment['trust'],
      dhcp: values.dhcp
        ? {
            from: text(values, 'from'),
            to: text(values, 'to'),
            lease_time: Number(text(values, 'lease')) || 43200,
            dns: words(text(values, 'dns')),
            ntp: words(text(values, 'ntp')),
          }
        : null,
    }),
    row: (item) => [
      item.name,
      joined(
        item.subnet,
        item.vlan ? `VLAN ${formatNumber(Number(item.vlan))}` : '',
        t(`sites.trust.${item.trust}`),
        item.dhcp !== null && 'DHCP',
      ),
    ],
  };
  return (
    <Items
      kind={kind}
      items={draft.segments}
      change={(segments, was, now) => {
        const renamed = <T extends { segment: string }>(items: T[]) =>
          was && now
            ? items.map((each) =>
                each.segment === was.name ? { ...each, segment: now.name } : each,
              )
            : items;
        set({
          segments,
          devices: renamed(draft.devices),
          floating: renamed(draft.floating),
          witnesses: renamed(draft.witnesses),
        });
      }}
    />
  );
}

const segmentChoices = (draft: SiteDoc) =>
  draft.segments.map((each) => [each.name, each.name] as const);

/** The addresses held more than once among the gateways, the computers' own addresses, the
 * devices' fixed ones and the floating ones; the server refuses such a site. */
function clashes(draft: SiteDoc): Set<string> {
  const held = [
    ...draft.segments.flatMap((each) => [each.gateway, ...Object.values(each.addresses)]),
    ...draft.devices.map((each) => each.address),
    ...draft.floating.map((each) => each.address),
  ].filter(Boolean);
  return new Set(held.filter((each, at) => held.indexOf(each) !== at));
}

type DeviceColumn = 'title' | 'name' | 'address' | 'mac' | 'segment';

const byAddress = (a: string, b: string) =>
  (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b, undefined, { numeric: true });

function deviceKind(draft: SiteDoc, t: (key: MessageKey) => string): Kind<SiteDevice> {
  return {
    title: 'sites.devices',
    add: 'sites.device.add',
    inputs: () => [
      { key: 'title', label: t('sites.displayName'), kind: 'text' },
      { key: 'name', label: t('sites.name'), kind: 'text' },
      { key: 'mac', label: t('sites.mac'), kind: 'text' },
      { key: 'segment', label: t('sites.segment'), kind: 'choice', options: segmentChoices(draft) },
      { key: 'address', label: t('sites.fixedAddress'), kind: 'text' },
      { key: 'everywhere', label: t('sites.everywhere'), kind: 'check' },
    ],
    blank: () => ({
      title: '',
      name: '',
      mac: '',
      segment: draft.segments[0]?.name ?? '',
      address: '',
      everywhere: false,
    }),
    open: (item) => ({ ...item, title: item.title ?? '' }),
    close: (values) => ({
      title: text(values, 'title'),
      name: text(values, 'name').toLowerCase(),
      mac: text(values, 'mac').toLowerCase(),
      segment: text(values, 'segment'),
      address: text(values, 'address'),
      everywhere: values.everywhere === true,
    }),
    row: (item) => [item.name, joined(item.segment, item.address, item.mac)],
  };
}

/** The devices changed, a publication or forward that named a renamed device following it. */
function devicesChanged(
  draft: SiteDoc,
  devices: SiteDevice[],
  was?: SiteDevice,
  now?: SiteDevice,
): Partial<SiteDoc> {
  const renamed = <T extends { target: string }>(items: T[]) =>
    was && now && was.name !== now.name
      ? items.map((each) => (each.target === was.name ? { ...each, target: now.name } : each))
      : items;
  return { devices, services: renamed(draft.services), forwards: renamed(draft.forwards) };
}

/** A device of the site opened, or a new one from `seed`. */
function DeviceDialog({
  draft,
  set,
  device,
  seed,
  onClose,
}: Part & { device?: SiteDevice; seed?: SiteDevice; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <ItemDialog
      heading={device ? (device.title ?? '') || device.name : t('sites.device.add')}
      kind={deviceKind(draft, t)}
      item={device}
      seed={seed}
      onClose={onClose}
      onDone={(now) => {
        set(
          devicesChanged(
            draft,
            device
              ? draft.devices.map((each) => (each === device ? now : each))
              : [...draft.devices, now],
            device,
            now,
          ),
        );
        onClose();
      }}
    />
  );
}

function Devices({ draft, set }: Part) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [segment, setSegment] = useState('');
  const [sort, setSort] = useState<DeviceColumn>('address');
  const [adding, setAdding] = useState<{ seed?: SiteDevice } | null>(null);
  const sought = query.trim().toLowerCase();
  const change = (devices: SiteDevice[], was?: SiteDevice, now?: SiteDevice) =>
    set(devicesChanged(draft, devices, was, now));
  const edit = (was: SiteDevice, patch: Partial<SiteDevice>) => {
    const now = { ...was, ...patch };
    change(
      draft.devices.map((each) => (each === was ? now : each)),
      was,
      now,
    );
  };
  const shown = draft.devices
    .filter(
      (device) =>
        (!segment || device.segment === segment) &&
        (!sought ||
          [device.title ?? '', device.name, device.address, device.mac].some((each) =>
            each.toLowerCase().includes(sought),
          )),
    )
    .sort((a, b) =>
      sort === 'address'
        ? byAddress(a.address, b.address)
        : (a[sort] ?? '').localeCompare(b[sort] ?? '') || byAddress(a.address, b.address),
    );
  const columns: [DeviceColumn, MessageKey][] = [
    ['title', 'sites.displayName'],
    ['name', 'sites.name'],
    ['address', 'sites.fixedAddress'],
    ['mac', 'sites.mac'],
    ['segment', 'sites.segment'],
  ];
  const cell = 'px-1 py-1';
  const taken = clashes(draft);
  return (
    <>
      <OnNetwork draft={draft} onAdd={(seed) => setAdding({ seed })} />
      <Headed
        heading={t('sites.devices')}
        action={
          <button
            type="button"
            className={button}
            disabled={draft.segments.length === 0}
            onClick={() => setAdding({})}
          >
            <Plus size={16} aria-hidden />
            {t('sites.device.add')}
          </button>
        }
      >
        <div className={inline}>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('sites.search')}
            aria-label={t('sites.search')}
            className={field}
          />
          <Picker
            label={t('sites.segment')}
            value={segment}
            options={[['', t('sites.allSegments')], ...segmentChoices(draft)]}
            onChange={setSegment}
          />
        </div>
        {shown.length > 0 && (
          <div className="overflow-x-auto">
            <table aria-label={t('sites.devices')} className="w-full border-collapse text-sm">
              <thead className="text-left text-muted">
                <tr className="border-b border-line">
                  {columns.map(([column, label]) => (
                    <th
                      key={column}
                      className="px-1 py-2 font-normal"
                      aria-sort={sort === column ? 'ascending' : undefined}
                    >
                      <button type="button" onClick={() => setSort(column)}>
                        {t(label)}
                      </button>
                    </th>
                  ))}
                  <th className="px-1 py-2 font-normal">{t('sites.everywhere')}</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {shown.map((device) => (
                  <tr key={draft.devices.indexOf(device)} className="border-b border-line">
                    <td className={cell}>
                      <CellText
                        label={`${t('sites.displayName')}: ${device.name}`}
                        value={device.title ?? ''}
                        onCommit={(title) => edit(device, { title })}
                      />
                    </td>
                    <td className={cell}>
                      <CellText
                        label={`${t('sites.name')}: ${device.name}`}
                        value={device.name}
                        onCommit={(name) => edit(device, { name: name.toLowerCase() })}
                      />
                    </td>
                    <td className={cell}>
                      <CellText
                        label={`${t('sites.fixedAddress')}: ${device.name}`}
                        invalid={taken.has(device.address)}
                        value={device.address}
                        onCommit={(address) => edit(device, { address })}
                      />
                    </td>
                    <td className={cell}>
                      <CellText
                        label={`${t('sites.mac')}: ${device.name}`}
                        value={device.mac}
                        onCommit={(mac) => edit(device, { mac: mac.toLowerCase() })}
                      />
                    </td>
                    <td className={cell}>
                      <select
                        aria-label={`${t('sites.segment')}: ${device.name}`}
                        value={device.segment}
                        onChange={(event) => edit(device, { segment: event.target.value })}
                        className={cellField}
                      >
                        {segmentChoices(draft).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className={`${cell} text-center`}>
                      <input
                        type="checkbox"
                        aria-label={`${t('sites.everywhere')}: ${device.name}`}
                        checked={device.everywhere}
                        onChange={(event) => edit(device, { everywhere: event.target.checked })}
                      />
                    </td>
                    <td className="pr-1">
                      <ActionsMenu>
                        <MenuItem
                          icon={Trash2}
                          label={t('sites.delete')}
                          onSelect={() => change(draft.devices.filter((each) => each !== device))}
                        />
                      </ActionsMenu>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Headed>
      {adding && (
        <DeviceDialog draft={draft} set={set} seed={adding.seed} onClose={() => setAdding(null)} />
      )}
    </>
  );
}

const cellField =
  'w-full min-w-0 rounded border border-transparent bg-transparent px-1 py-1 text-ink hover:border-line focus:border-control focus:bg-surface';

/** A cell's text, taken when it is left or Enter is pressed, so a half typed address or name
 * renames nothing on the way. */
function CellText({
  label,
  value,
  invalid,
  onCommit,
}: {
  label: string;
  value: string;
  invalid?: boolean;
  onCommit: (value: string) => void;
}) {
  const [typed, setTyped] = useState(value);
  const [was, setWas] = useState(value);
  if (value !== was) {
    setWas(value);
    setTyped(value);
  }
  const commit = () => {
    const now = typed.trim();
    if (now !== value) onCommit(now);
  };
  return (
    <input
      aria-label={label}
      value={typed}
      onChange={(event) => setTyped(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commit();
        }
        if (event.key === 'Escape') setTyped(value);
      }}
      aria-invalid={invalid || undefined}
      className={`${cellField} aria-invalid:border-danger aria-invalid:text-danger`}
    />
  );
}

interface Given {
  network: string;
  mac: string;
  address: string;
  name?: string;
  expires: string;
  fixed?: boolean;
}

/** The devices the site's computers have handed an address to and the site does not know yet. */
function OnNetwork({ draft, onAdd }: { draft: SiteDoc; onAdd: (device: SiteDevice) => void }) {
  const { t, formatDate } = useI18n();
  const asked = useQueries({
    queries: draft.machines.map((machine) => ({
      queryKey: ['computers', machine.computer, 'netexec'],
      queryFn: () =>
        computerApi(machine.computer, t).get<{ leases: Given[] | null }>('/v1/netexec'),
      refetchInterval: 30_000,
      retry: false,
    })),
  });
  const known = new Set(draft.devices.map((each) => each.mac));
  const now = Date.now();
  const found = new Map<string, Given>();
  for (const each of asked.flatMap((answer) => answer.data?.leases ?? [])) {
    if (each.fixed || known.has(each.mac) || Date.parse(each.expires) <= now) continue;
    const held = found.get(each.mac);
    if (!held || Date.parse(held.expires) < Date.parse(each.expires)) found.set(each.mac, each);
  }
  const seen = [...found.values()].sort((a, b) =>
    a.address.localeCompare(b.address, undefined, { numeric: true }),
  );
  if (seen.length === 0) return null;
  return (
    <Headed heading={t('sites.online')}>
      <ul aria-label={t('sites.online')} className="flex flex-col">
        {seen.map((each) => (
          <li key={each.mac}>
            <button
              type="button"
              className={`${sideRow} w-full text-left`}
              onClick={() =>
                onAdd({
                  name: each.name ?? '',
                  mac: each.mac,
                  segment: each.network,
                  address: '',
                  everywhere: false,
                })
              }
            >
              <span className="truncate">{each.name || each.mac}</span>
              <span className="min-w-0 flex-1 truncate text-muted">
                {joined(each.network, each.address, each.mac, formatDate(each.expires))}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Headed>
  );
}

const targets = (draft: SiteDoc) =>
  draft.devices.filter((each) => each.address).map((each) => [each.name, each.address] as const);

const REACHES = ['both', 'home', 'outside'] as const;

function Services({ draft, set }: Part) {
  const { t } = useI18n();
  const kind: Kind<SiteService> = {
    title: 'sites.services',
    add: 'sites.service.add',
    inputs: (values) => [
      { key: 'name', label: t('sites.publicName'), kind: 'text' },
      { key: 'target', label: t('sites.target'), kind: 'text', options: targets(draft) },
      { key: 'port', label: t('sites.port'), kind: 'text' },
      {
        key: 'kind',
        label: t('sites.kind'),
        kind: 'choice',
        options: [
          ['web', t('sites.kind.web')],
          ['ssh', 'SSH'],
          ['tcp', 'TCP'],
        ],
      },
      {
        key: 'reach',
        label: t('sites.reach'),
        kind: 'choice',
        options: REACHES.map((reach) => [reach, t(`sites.reach.${reach}`)] as const),
      },
      ...(values.kind === 'web'
        ? [
            {
              key: 'scheme',
              label: t('sites.scheme'),
              kind: 'choice',
              options: [
                ['', t('sites.scheme.found')],
                ['http', 'HTTP'],
                ['https', 'HTTPS'],
              ],
            } as const,
            { key: 'no_chunk', label: t('sites.noChunk'), kind: 'check' } as const,
          ]
        : []),
    ],
    blank: () => ({
      name: draft.zone ? `.${draft.zone}` : '',
      target: '',
      port: '',
      kind: 'web',
      reach: 'both',
      scheme: '',
      no_chunk: false,
    }),
    open: (item) => ({ ...item, port: String(item.port) }),
    close: (values) => {
      const web = values.kind === 'web';
      return {
        name: text(values, 'name').toLowerCase(),
        kind: text(values, 'kind') as SiteService['kind'],
        target: text(values, 'target'),
        port: number(text(values, 'port')) as number,
        scheme: (web ? text(values, 'scheme') : '') as SiteService['scheme'],
        reach: text(values, 'reach') as SiteService['reach'],
        no_chunk: web && values.no_chunk === true,
      };
    },
    row: (item) => [
      item.name,
      joined(`${item.target}:${item.port}`, t(`sites.reach.${item.reach}`)),
    ],
  };
  return <Items kind={kind} items={draft.services} change={(services) => set({ services })} />;
}

function Forwards({ draft, set }: Part) {
  const { t } = useI18n();
  const kind: Kind<SiteForward> = {
    title: 'sites.forwards',
    add: 'sites.forward.add',
    inputs: () => [
      {
        key: 'protocol',
        label: t('sites.protocol'),
        kind: 'choice',
        options: [
          ['tcp', 'TCP'],
          ['udp', 'UDP'],
        ],
      },
      { key: 'port', label: t('sites.publicPort'), kind: 'text' },
      { key: 'target', label: t('sites.target'), kind: 'text', options: targets(draft) },
      { key: 'target_port', label: t('sites.targetPort'), kind: 'text' },
    ],
    blank: () => ({ protocol: 'tcp', port: '', target: '', target_port: '' }),
    open: (item) => ({ ...item, target_port: String(item.target_port ?? '') }),
    close: (values) => {
      const forward: SiteForward = {
        protocol: text(values, 'protocol') as SiteForward['protocol'],
        port: text(values, 'port'),
        target: text(values, 'target'),
      };
      if (text(values, 'target_port'))
        forward.target_port = number(text(values, 'target_port')) as number;
      return forward;
    },
    row: (item) => [
      `${item.protocol.toUpperCase()} ${item.port}`,
      item.target_port ? `${item.target}:${item.target_port}` : item.target,
    ],
  };
  return <Items kind={kind} items={draft.forwards} change={(forwards) => set({ forwards })} />;
}

function Records({ draft, set }: Part) {
  const { t } = useI18n();
  const kind: Kind<SiteRecord> = {
    title: 'sites.names',
    add: 'sites.record.add',
    inputs: () => [
      { key: 'name', label: t('sites.name'), kind: 'text' },
      { key: 'address', label: t('sites.address'), kind: 'text' },
    ],
    blank: () => ({ name: '', address: '' }),
    open: (item) => ({ ...item }),
    close: (values) => ({
      name: text(values, 'name').toLowerCase(),
      address: text(values, 'address'),
    }),
    row: (item) => [item.name, item.address],
  };
  return <Items kind={kind} items={draft.names} change={(names) => set({ names })} />;
}

const FLOATS = ['ingress', 'app', 'token'] as const;

function Floating({ draft, set }: Part) {
  const { t } = useI18n();
  const places = [['', 'WAN'] as const, ...segmentChoices(draft)];
  const kind: Kind<SiteFloating> = {
    title: 'sites.floating',
    add: 'sites.floating.add',
    inputs: () => [
      { key: 'address', label: t('sites.address'), kind: 'text' },
      { key: 'segment', label: t('sites.segment'), kind: 'choice', options: places },
      {
        key: 'role',
        label: t('sites.role'),
        kind: 'choice',
        options: FLOATS.filter((role) => role !== 'token' || !draft.routed_elsewhere).map(
          (role) => [role, t(`sites.float.${role}`)] as const,
        ),
      },
    ],
    blank: () => ({ address: '', segment: draft.segments[0]?.name ?? '', role: 'ingress' }),
    open: (item) => ({ ...item }),
    close: (values) => ({
      address: text(values, 'address'),
      segment: text(values, 'segment'),
      role: text(values, 'role') as SiteFloating['role'],
    }),
    row: (item) => [item.address, joined(item.segment || 'WAN', t(`sites.float.${item.role}`))],
  };
  return <Items kind={kind} items={draft.floating} change={(floating) => set({ floating })} />;
}

function Witnesses({ draft, set }: Part) {
  const { t } = useI18n();
  const places = [['', 'WAN'] as const, ...segmentChoices(draft)];
  const kind: Kind<SiteWitness> = {
    title: 'sites.witnesses',
    add: 'sites.witness.add',
    inputs: () => [
      { key: 'address', label: t('sites.address'), kind: 'text' },
      { key: 'segment', label: t('sites.segment'), kind: 'choice', options: places },
    ],
    blank: () => ({ address: '', segment: draft.segments[0]?.name ?? '' }),
    open: (item) => ({ ...item }),
    close: (values) => ({ address: text(values, 'address'), segment: text(values, 'segment') }),
    row: (item) => [item.address, item.segment || 'WAN'],
  };
  return <Items kind={kind} items={draft.witnesses} change={(witnesses) => set({ witnesses })} />;
}
