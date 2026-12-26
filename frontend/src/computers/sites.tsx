import { NeighboursOutdated } from './NeighboursOutdated';
import { Chart } from '../machines/Chart';
import { InternetGauge } from './InternetGauge';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Cable,
  Globe,
  Monitor,
  Network,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  Navigate,
  NavLink,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router';
import { ApiError, deleteJson, getFreshJson, postJson, putJson } from '../api';
import type { Inventory, ObservedDevice } from './inventory';
import { ActionButtons, ChoiceList, type RowAction } from '../choice';
import { useChoice } from '../choosing';
import { SearchField } from '../searchField';
import { Close, ChipsField, ConfirmDialog, Labelled, Modal, NumberField, Picker } from '../dialogs';
import { Headed, inline } from '../headed';
import { PageHead } from '../pageHead';
import { isMessageKey, useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import type { NetworkState } from '../machines/contract';
import { table } from '../machines/parts';
import { useFormats } from '../machines/words';
import {
  Button,
  Check,
  IconButton,
  Input,
  LinkButton,
  Select,
  SideButton,
  SortHeader,
  type Tab,
  Tabs,
  TextArea,
  TextLink,
  Wide,
} from '../controls';
import { sideRow } from '../styles';
import {
  computerApi,
  refusalText,
  useConnectorRemoved,
  useConnectorSaved,
  useSiteRemoved,
  useSiteSaved,
  useSiteExpiry,
  useSiteInternet,
  useSiteDaily,
  useSiteMap,
  useSites,
  useSiteTested,
  type Site,
  type SiteConnector,
  type SiteExpiry,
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
import { lazily } from '../lazily';
import { same } from '../same';

const SiteMapView = lazily(() => import('./siteMap'), 'SiteMapView');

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

/** The sites' networks (N2) in Infra's left column, each one document every machine of the site
 * makes its network of. */
export function SiteSide({ heading }: { heading: ReactNode }) {
  const { t } = useI18n();
  const listed = useSites();
  const removed = useSiteRemoved();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const choice = useChoice(listed.data?.sites.map((site) => site.id) ?? []);
  const [removing, setRemoving] = useState<Site[] | null>(null);
  const actions = (on: Site[]): RowAction[] => [
    {
      icon: Plus,
      label: t('sites.add'),
      onSelect: () => void navigate('/computers/sites/new'),
    },
    {
      icon: Trash2,
      label: t('sites.remove'),
      disabled: removed.isPending,
      onSelect: () => setRemoving(on),
    },
  ];
  return (
    <section aria-label={t('sites.title')} className="flex flex-col gap-1">
      {heading}
      {pathname.startsWith('/computers/sites') && (
        <NavLink to="/computers/sites/drafts" className={sideRow}>
          {t('sites.drafts')}
        </NavLink>
      )}
      {listed.error && <Refusal error={listed.error} />}
      {listed.data && pathname.startsWith('/computers/sites') && (
        <ChoiceList
          items={listed.data.sites}
          idOf={(site) => site.id}
          choice={choice}
          label={t('sites.title')}
          className="gap-0.5"
          rowClass="rounded"
          actions={actions}
          onRemove={setRemoving}
        >
          {(site, { opener }) => (
            <NavLink {...opener} to={`/computers/sites/${site.id}`} className={`${sideRow} flex-1`}>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{site.name}</span>
                <span className="truncate text-xs font-normal text-muted">{site.domain}</span>
              </span>
            </NavLink>
          )}
        </ChoiceList>
      )}
      {removed.error && <Refusal error={removed.error} />}
      {removing && (
        <ConfirmDialog
          heading={t('sites.remove')}
          confirmLabel={t('sites.remove')}
          onClose={() => setRemoving(null)}
          onConfirm={() =>
            void Promise.all(removing.map((site) => removed.mutateAsync(site.id))).then(() => {
              choice.choose([]);
              if (removing.some((site) => pathname === `/computers/sites/${site.id}`))
                void navigate('/computers/sites', { replace: true });
            })
          }
        >
          {removing.map((site) => site.name).join(', ')}
        </ConfirmDialog>
      )}
    </section>
  );
}

/** The site's internet through its active router: the traffic now, the last test and a new one. */
function Internet({ site, nameOf }: { site: Site; nameOf: (id: string) => string }) {
  const { t, formatDate, formatAmount } = useI18n();
  const { rate } = useFormats();
  const tested = useSiteTested(site.id);
  const daily = useSiteDaily(site.id);
  const live = useSiteInternet(site.id, tested.isPending);
  const now = live.error ? null : live.data?.rate;
  const outdated = now && !now.parallel ? [now.computer] : (live.data?.outdated ?? []);
  const last = site.speed;
  const history = site.measurements?.history;
  return (
    <Headed
      icon={Globe}
      heading={t('sites.internet')}
      action={
        <Button disabled={tested.isPending || !now?.parallel} onClick={() => tested.mutate()}>
          {t(tested.isPending ? 'sites.internet.testing' : 'sites.internet.test')}
        </Button>
      }
    >
      {outdated.length > 0 && (
        <p role="alert" className="text-sm text-danger">
          {t('sites.internet.outdated')}: {outdated.map(nameOf).join(', ')}
        </p>
      )}
      {live.error && <Refusal error={live.error} />}
      {tested.error && <Refusal error={tested.error} />}
      {daily.error && <Refusal error={daily.error} />}
      <Check
        label={t('sites.internet.daily')}
        checked={site.daily}
        disabled={daily.isPending || (!site.daily && !now?.parallel)}
        onChange={(value) => daily.mutate(value)}
      />
      <div className="grid grid-cols-2 gap-4">
        {(['down', 'up'] as const).map((direction) => (
          <InternetGauge
            key={direction}
            direction={direction}
            current={now?.[direction]}
            measurements={site.measurements}
          />
        ))}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {last && !last.error && (
          <>
            <dt className="text-muted">{t('sites.internet.last')}</dt>
            <dd>
              {t('sites.internet.down')} {rate(last.down)} · {t('sites.internet.up')}{' '}
              {rate(last.up)} · {t('sites.internet.latency')} {formatAmount(last.latency)} ms ·{' '}
              {formatDate(last.at)} · {last.servers.join(' + ')}
            </dd>
          </>
        )}
      </dl>
      {last?.error && (
        <p role="alert" className="text-sm text-danger">
          {t('sites.internet.failed')} {formatDate(last.at)}: {last.error}
        </p>
      )}
      {history && history.length > 1 && (
        <Chart
          title={t('sites.internet.history')}
          times={history.map((point) => new Date(point.at))}
          format={rate}
          series={[
            { label: t('sites.internet.down'), values: history.map((point) => point.down) },
            { label: t('sites.internet.up'), values: history.map((point) => point.up) },
          ]}
        />
      )}
    </Headed>
  );
}

/** The section opens a site: the first, or a new one while there is none. */
export function SiteFirst() {
  const listed = useSites();
  const [search] = useSearchParams();
  if (listed.error) return <Refusal error={listed.error} />;
  if (!listed.data) return null;
  const computer = search.get('computer');
  const holding = computer
    ? listed.data.sites.find((site) => site.machines.some((each) => each.computer === computer))
    : undefined;
  if (holding) return <Navigate to={`/computers/sites/${holding.id}?${search}`} replace />;
  const first = listed.data.sites[0];
  return <Navigate to={`/computers/sites/${first ? first.id : 'new'}`} replace />;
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

interface RouterDraft {
  ethernet: NonNullable<Inventory['ethernet']>;
  wan: string | null;
  id: number;
  revision: number;
  model: SiteDoc;
  vlans: number[];
  observations: ObservedDevice[];
  review: (ObservedDevice & { problem: 'noName' | 'outside' | 'conflict' | 'gateway' | 'noMac' })[];
}

const draftPath = '/api/network/drafts';
const draftKey = ['network', 'drafts'];

function useProposal() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (
      source:
        | Pick<Inventory, 'hostname' | 'network' | 'vlans' | 'neighbours' | 'ethernet'>
        | { name: string },
    ) => postJson<RouterDraft>(draftPath, source),
    onSuccess: (proposal) => {
      client.setQueryData([...draftKey, proposal.id], proposal);
      void client.invalidateQueries({ queryKey: draftKey, exact: true });
    },
  });
}

export function ProposeRouter({ source }: { source: Inventory }) {
  const { t } = useI18n();
  const create = useProposal();
  const { hostname, network, neighbours, vlans, ethernet } = source;
  return (
    <div className={inline}>
      {create.data ? (
        <TextLink
          href={'/computers/sites/drafts?draft=' + create.data.id}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('sites.draftOpen')} · {create.data.model.name}
        </TextLink>
      ) : (
        <Button
          disabled={create.isPending}
          onClick={() => create.mutate({ hostname, network, neighbours, vlans, ethernet })}
        >
          {t('sites.draftMake')}
        </Button>
      )}
      {create.error && <Refusal error={create.error} />}
    </div>
  );
}

export function Drafts() {
  const { t } = useI18n();
  const [search, choose] = useSearchParams();
  const id = Number(search.get('draft'));
  const [adding, setAdding] = useState(false);
  const create = useProposal();
  const list = useQuery({
    queryKey: draftKey,
    queryFn: () => getFreshJson<{ drafts: { id: number; name: string }[] }>(draftPath),
  });
  return (
    <div className="flex flex-col gap-4">
      <PageHead title={t('sites.drafts')} />
      <div className={inline}>
        {list.data && list.data.drafts.length > 0 && (
          <Picker<number>
            label={t('sites.draft')}
            value={id}
            options={[[0, '—'], ...list.data.drafts.map((d) => [d.id, d.name] as const)]}
            onChange={(value) => choose(value ? { draft: String(value) } : {})}
          />
        )}
        <IconButton onClick={() => setAdding(true)} label={t('sites.draftNew')}>
          <Plus size={16} aria-hidden />
        </IconButton>
      </div>
      {adding && (
        <Kept
          label={t('sites.name')}
          value=""
          opened
          onCancel={() => setAdding(false)}
          onCommit={(name) => {
            setAdding(false);
            create.mutate({ name }, { onSuccess: (d) => choose({ draft: String(d.id) }) });
          }}
        />
      )}
      {list.error && <Refusal error={list.error} />}
      {create.error && <Refusal error={create.error} />}
      {id > 0 && <DraftEditor key={id} id={id} close={() => choose({})} />}
    </div>
  );
}

function DraftEditor({ id, close }: { id: number; close: () => void }) {
  const { t } = useI18n();
  const client = useQueryClient();
  const [removing, setRemoving] = useState(false);
  const url = draftPath + '/' + id;
  const queryKey = [...draftKey, id];
  const result = useQuery({ queryKey, queryFn: () => getFreshJson<RouterDraft>(url) });
  const save = useMutation({
    mutationFn: (payload: { model: SiteDoc; revision: number }) =>
      putJson<RouterDraft>(url, payload),
    onSuccess: (next) => {
      client.setQueryData(queryKey, next);
      void client.invalidateQueries({ queryKey: draftKey, exact: true });
    },
    onError: () => void result.refetch(),
  });
  const remove = useMutation({
    mutationFn: (revision: number) => deleteJson(url, { revision }),
    onSuccess: () => {
      close();
      void client.invalidateQueries({ queryKey: draftKey, exact: true });
    },
  });
  if (result.error) return <Refusal error={result.error} />;
  if (!result.data) return <p role="status">{t('computers.loading')}</p>;
  const { model: draft, revision, review, observations, vlans, ethernet, wan } = result.data;
  const set: Part['set'] = (change) =>
    save.mutateAsync({ model: { ...draft, ...change }, revision });
  const put = (change: Partial<SiteDoc>) =>
    save.mutate({ model: { ...draft, ...change }, revision });
  return (
    <>
      {save.error && <Refusal error={save.error} />}
      <Tabs
        label={t('sites.draft')}
        tabs={narrow([
          {
            id: 'network',
            label: t('sites.tab.network'),
            content: () => (
              <>
                <Kept
                  label={t('sites.name')}
                  value={draft.name}
                  onCommit={(name) => put({ name })}
                />
                {ethernet.length > 0 && (
                  <Headed heading={t('sites.ports')}>
                    {ethernet.map((p) => (
                      <div key={p.name}>
                        {[
                          p.lan ? t('sites.draftLan') : p.pci === wan ? t('sites.draftWan') : '',
                          p.name,
                          p.pci,
                          p.mac,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    ))}
                    {new Set(ethernet.map((p) => p.mac)).size < ethernet.length && (
                      <p role="status" className="text-danger">
                        {t('sites.sharedMac')}
                      </p>
                    )}
                  </Headed>
                )}
                <Segments draft={draft} set={set} nameOf={(value) => value} />
                {vlans.length > 0 && (
                  <p role="status" className="text-danger">
                    {t('sites.draftVlans')} · {vlans.join(', ')}
                  </p>
                )}
              </>
            ),
          },
          {
            id: 'devices',
            label: t('sites.tab.devices') + ' ' + draft.devices.length,
            content: () => <Devices draft={draft} set={set} />,
          },
          {
            id: 'dns',
            label: t('sites.tab.dns'),
            content: () => (
              <>
                <Kept
                  label={t('sites.domain')}
                  value={draft.domain}
                  onCommit={(domain) => put({ domain })}
                />
                <Records draft={draft} set={set} />
                <Kept
                  label={t('sites.blocked')}
                  value={draft.blocked.join('\n')}
                  lines
                  onCommit={(blocked) => put({ blocked: blocked ? blocked.split('\n') : [] })}
                />
              </>
            ),
          },
          {
            id: 'review',
            label: t('sites.draftReview') + ' ' + review.length,
            content: () => (
              <>
                <Headed heading={t('sites.draftReview')}>
                  {review.map((row) => (
                    <div key={row.address + row.mac} className="text-danger">
                      {[row.name, row.address, row.mac, t(`sites.draft.${row.problem}`)]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  ))}
                </Headed>
                <Headed heading={t('sites.draftObserved')}>
                  {observations.map((row) => (
                    <div key={row.address + row.mac}>
                      {[row.name, row.address, row.mac, t(`sites.source.${row.source}`)]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  ))}
                </Headed>
              </>
            ),
          },
        ])}
      />
      <div className={inline}>
        <IconButton
          disabled={save.isPending}
          onClick={() => setRemoving(true)}
          label={t('sites.draftRemove')}
        >
          <Trash2 size={16} aria-hidden />
        </IconButton>
      </div>
      {removing && (
        <ConfirmDialog
          heading={t('sites.draftRemove')}
          confirmLabel={t('sites.draftRemove')}
          onClose={() => setRemoving(false)}
          onConfirm={() => remove.mutate(revision)}
        >
          {draft.name}
          {remove.error && <Refusal error={remove.error} />}
        </ConfirmDialog>
      )}
    </>
  );
}

function documentOf(site: Site | undefined): SiteDoc {
  if (!site) return NEW;
  const {
    id: _id,
    revision: _revision,
    changed_at: _changed,
    connectors: _connectors,
    unpointed: _unpointed,
    delivered: _delivered,
    speed: _speed,
    daily: _daily,
    measurements: _measurements,
    ...doc
  } = site;
  return doc;
}

function Editor({ site, computers }: { site: Site | undefined; computers: Sites['computers'] }) {
  const { t, formatNumber, formatDate } = useI18n();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  // A server's page sends its port alert here, for its trunk to move to that port.
  const [trunkTo] = useState(() => {
    const computer = search.get('computer');
    const mac = search.get('port');
    return computer && mac ? { computer, mac: mac.toLowerCase() } : undefined;
  });
  const saved = useSiteSaved(site?.id);
  const stored = documentOf(site);
  // What the page shows: the stored site with the changes still on their way to it.
  const [draft, setDraft] = useState(stored);
  const [base, setBase] = useState(site?.revision);
  const [follows, setFollows] = useState<string[]>([]);
  const [failed, setFailed] = useState<unknown>(null);
  const [pending, setPending] = useState(0);
  const made = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const confirmed = useRef(stored);
  const [mapSegment, setMapSegment] = useState('');
  const [mapView, setMapView] = useState<MapView>('physical');
  const [opened, setOpened] = useState<{ device?: SiteDevice; seed?: SiteDevice } | null>(null);
  if (site?.revision !== base) {
    setBase(site?.revision);
    if (pending === 0) setDraft(stored);
  }
  useEffect(() => {
    if (pending === 0) confirmed.current = stored;
  });
  const taken = [...clashes(draft)];
  // Each change is saved as it is made, one after another, onto what the server last took, so
  // that one refused does not ride along with the next.
  const set = (change: Partial<SiteDoc>, followed: string[] = []) => {
    made.current += 1;
    const at = made.current;
    setPending((count) => count + 1);
    setDraft((given) => ({ ...given, ...change }));
    const run = queue.current
      .then(() => saved.mutateAsync({ ...confirmed.current, ...change }))
      .then(
        (answer) => {
          confirmed.current = documentOf(answer.site);
          // The last change in, the page shows the site as the server keeps it.
          if (made.current === at) setDraft(confirmed.current);
          setFollows(followed);
          setFailed(null);
          if (!site) void navigate(`/computers/sites/${answer.site.id}`, { replace: true });
        },
        (error: unknown) => {
          setDraft(confirmed.current);
          throw error;
        },
      )
      .finally(() => setPending((count) => count - 1));
    queue.current = run.catch(() => undefined);
    return run;
  };
  /** A change made on the page itself, its refusal said at the top. */
  const put = (change: Partial<SiteDoc>) => void set(change).catch(setFailed);
  const nameOf = (id: string) => computers.find((each) => each.id === id)?.name ?? id;
  const behind = site ? site.delivered.filter((each) => each.revision < site.revision) : [];
  const waiting = behind.filter((each) => !each.error);
  const refused = behind.filter((each) => each.error);
  return (
    <div className="flex flex-col gap-8">
      <section aria-label={t('sites.one')} className="flex max-w-3xl flex-col gap-3">
        <PageHead
          title={site ? site.name : t('sites.add')}
          under={
            site &&
            `${t('sites.revision')} ${formatNumber(site.revision)} · ${formatDate(site.changed_at)}`
          }
        />
        {!site && (
          <Kept
            label={t('sites.name')}
            value={draft.name}
            opened
            onCommit={(name) => put({ name })}
            onCancel={() => void navigate('/computers/sites')}
          />
        )}
        {taken.length > 0 && (
          <p role="alert" className="text-sm text-danger">
            {t('sites.addressTaken')}: {taken.join(', ')}
          </p>
        )}
        {failed instanceof Error && <Refusal error={failed} />}
        {follows.length > 0 && (
          <div role="status" className="text-sm">
            <p className="text-muted">{t('sites.followed')}</p>
            <ul>
              {follows.map((each) => (
                <li key={each}>{each}</li>
              ))}
            </ul>
          </div>
        )}
        {site && site.unpointed.length > 0 && (
          <div role="alert" className="text-sm text-danger">
            <p>{t('sites.unpointed')}</p>
            <ul>
              {site.unpointed.map((each) => (
                <li key={each.name}>
                  {each.name}:{' '}
                  {each.error === 'elsewhere' ? t('sites.unpointed.elsewhere') : each.error}
                </li>
              ))}
            </ul>
          </div>
        )}
        {waiting.length > 0 && (
          <p role="status" className="text-sm text-muted">
            {t('sites.waiting')}: {waiting.map((each) => nameOf(each.computer)).join(', ')}
          </p>
        )}
        {refused.length > 0 && (
          <div role="alert" className="text-sm text-danger">
            <p>{t('sites.refused')}</p>
            <ul>
              {refused.map((each) => (
                <li key={each.computer}>
                  {nameOf(each.computer)}: {each.error}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
      {site && (
        <Tabs
          label={t('sites.one')}
          initial={trunkTo ? 'failover' : undefined}
          tabs={narrow([
            {
              id: 'network',
              label: t('sites.tab.network'),
              content: () => (
                <>
                  <Kept
                    label={t('sites.name')}
                    value={draft.name}
                    onCommit={(name) => put({ name })}
                  />
                  <Check
                    label={t('sites.ipv6')}
                    checked={draft.ipv6}
                    onChange={(ipv6) => put({ ipv6 })}
                  />
                  {draft.ports.some((each) => each.role === 'wan') && (
                    <Internet site={site} nameOf={nameOf} />
                  )}
                  <Segments draft={draft} set={set} nameOf={nameOf} />
                  {site && <Connectors site={site} />}
                </>
              ),
            },
            {
              id: 'devices',
              label: `${t('sites.tab.devices')} ${formatNumber(draft.devices.length)}`,
              content: () => <Devices draft={draft} set={set} site={site?.id} />,
            },
            {
              id: 'publishing',
              label: `${t('sites.tab.publishing')} ${formatNumber(draft.services.length + draft.forwards.length)}`,
              content: () => (
                <>
                  <Kept
                    label={t('sites.zone')}
                    value={draft.zone}
                    onCommit={(zone) => put({ zone })}
                  />
                  <Kept
                    label={t('sites.email')}
                    value={draft.email}
                    onCommit={(email) => put({ email })}
                  />
                  <Tunnel draft={draft} set={set} />
                  <Services draft={draft} set={set} />
                  <Forwards draft={draft} set={set} />
                  {site && draft.services.length > 0 && <Expiry site={site} nameOf={nameOf} />}
                </>
              ),
            },
            {
              id: 'dns',
              label: t('sites.tab.dns'),
              content: () => (
                <>
                  <Kept
                    label={t('sites.domain')}
                    value={draft.domain}
                    onCommit={(domain) => put({ domain })}
                  />
                  <Records draft={draft} set={set} />
                  <Kept
                    label={t('sites.blocked')}
                    value={draft.blocked.join('\n')}
                    lines
                    onCommit={(blocked) => put({ blocked: blocked ? blocked.split('\n') : [] })}
                  />
                </>
              ),
            },
            {
              id: 'failover',
              label: t('sites.tab.failover'),
              content: () => (
                <>
                  {draft.routed_elsewhere ? (
                    <div className="flex flex-col items-start gap-2">
                      <strong role="alert" className="text-danger">
                        {t('sites.routingWarning')}
                      </strong>
                      <Button
                        disabled={saved.isPending || taken.length > 0 || refused.length > 0}
                        onClick={() => put({ routed_elsewhere: false })}
                      >
                        {t('sites.takeOver')}
                      </Button>
                    </div>
                  ) : (
                    <Check
                      label={t('sites.routedElsewhere')}
                      checked={false}
                      disabled={saved.isPending}
                      onChange={(routed_elsewhere) => put({ routed_elsewhere })}
                    />
                  )}
                  <Machines draft={draft} set={set} computers={computers} nameOf={nameOf} />
                  <Ports draft={draft} set={set} nameOf={nameOf} trunkTo={trunkTo} />
                  <Floating draft={draft} set={set} />
                  <Witnesses draft={draft} set={set} />
                </>
              ),
            },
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
                    segments={draft.segments}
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
          ])}
        />
      )}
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

/** The map and editable device table need the full page width. */
const narrow = (tabs: Tab[]): Tab[] =>
  tabs.map((tab) =>
    tab.id === 'map' || tab.id === 'devices'
      ? tab
      : {
          ...tab,
          content: () => <div className="flex max-w-3xl flex-col gap-4">{tab.content()}</div>,
        },
  );

const VENDORS = [['unifi', 'UniFi']] as const;
const networkRow = 'flex-wrap gap-y-1 text-left [overflow-wrap:anywhere]';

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
      icon={Cable}
      heading={t('sites.connectors')}
      action={
        <IconButton onClick={() => setEdited({})} label={t('sites.connector.add')}>
          <Plus size={16} aria-hidden />
        </IconButton>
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
            <SideButton
              {...opener}
              onClick={(event) => {
                opener.onClick(event);
                if (!event.defaultPrevented) setEdited({ connector });
              }}
              className={`${networkRow} flex-1`}
            >
              <span className="font-medium">
                {VENDORS.find(([vendor]) => vendor === connector.vendor)?.[1]}
              </span>
              <span className="text-muted">{connector.address}</span>
              {connector.version && <span className="text-muted">{connector.version}</span>}
              {(connector.error || connector.lost) && (
                <span className="basis-full text-danger">
                  {problemText(connector.lost ? 'connector_secret_lost' : connector.error, t)}
                </span>
              )}
            </SideButton>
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
          <Button onClick={onClose}>{t('tree.cancel')}</Button>
          <Button
            type="submit"
            tone="primary"
            disabled={
              saved.isPending ||
              !address ||
              !(secret || kept) ||
              (kept && !secret && vendor === connector.vendor && !chosen)
            }
          >
            {t('sites.save')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** The secret kept by the site, standing in its field until another is typed over it. */
const KEPT = '••••••••';

/** The site's Cloudflare tunnel, its three values saved together. */
function Tunnel({ draft, set }: Part) {
  const { t } = useI18n();
  const kind: Kind<SiteTunnel> = {
    title: 'sites.tunnel',
    add: 'sites.tunnel.add',
    inputs: () => [
      [
        { key: 'account_tag', label: t('sites.tunnel.account'), kind: 'text' },
        { key: 'tunnel_id', label: t('sites.tunnel.id'), kind: 'text' },
      ],
      { key: 'tunnel_secret', label: t('sites.tunnel.secret'), kind: 'text', secret: true },
    ],
    blank: () => ({ account_tag: '', tunnel_id: '', tunnel_secret: '' }),
    open: (item) => ({
      account_tag: item.account_tag,
      tunnel_id: item.tunnel_id,
      tunnel_secret: item.secret ? KEPT : '',
    }),
    close: (values) => {
      const tunnel: SiteTunnel = {
        account_tag: text(values, 'account_tag'),
        tunnel_id: text(values, 'tunnel_id'),
      };
      const secret = text(values, 'tunnel_secret');
      if (secret && secret !== KEPT) tunnel.tunnel_secret = secret;
      return tunnel;
    },
    columns: ['sites.tunnel.id', 'sites.tunnel.account'],
    row: (item) => [item.tunnel_id, item.account_tag],
  };
  return (
    <Items
      kind={kind}
      items={draft.tunnel ? [draft.tunnel] : []}
      disabled={draft.tunnel !== null}
      change={(tunnels) => set({ tunnel: tunnels[0] ?? null })}
    />
  );
}

function Text({
  label,
  value,
  onChange,
  options,
  secret,
  invalid,
  disabled,
}: {
  label: string;
  value: string;
  disabled?: boolean;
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
    <Labelled label={label}>
      {(id) => (
        <>
          <Input
            id={id}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onFocus={secret ? (event) => event.target.select() : undefined}
            type={secret ? 'password' : undefined}
            disabled={disabled}
            list={options ? list : undefined}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={invalid || undefined}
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
        </>
      )}
    </Labelled>
  );
}

/** A field of the site as it stands, changed in a row of its own and saved only on Save. */
function Kept({
  label,
  value,
  onCommit,
  lines,
  opened = false,
  onCancel,
}: {
  label: string;
  value: string;
  onCommit: (value: string) => void;
  /** Several values, one to a line. */
  lines?: boolean;
  /** Open from the start, as a new site's name is. */
  opened?: boolean;
  onCancel?: () => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(opened);
  const [typed, setTyped] = useState(value);
  const close = () => {
    setOpen(false);
    onCancel?.();
  };
  const tidy = (given: string) =>
    lines
      ? given
          .split('\n')
          .map((each) => each.trim())
          .filter(Boolean)
          .join('\n')
      : given.trim();
  return (
    <Headed
      icon={Network}
      heading={label}
      action={
        !open && (
          <IconButton
            onClick={() => {
              setTyped(value);
              setOpen(true);
            }}
            label={t('sites.edit')}
          >
            <Pencil size={16} aria-hidden />
          </IconButton>
        )
      }
    >
      {open ? (
        <form
          className={lines ? 'flex flex-col gap-2' : inline}
          onSubmit={(event) => {
            event.preventDefault();
            const now = tidy(typed);
            if (now !== value) onCommit(now);
            setOpen(false);
          }}
        >
          {lines ? (
            <TextArea
              aria-label={label}
              value={typed}
              autoFocus
              onChange={(event) => setTyped(event.target.value)}
              rows={Math.min(Math.max(typed.split('\n').length + 1, 2), 12)}
              className="font-mono text-sm"
            />
          ) : (
            <Input
              aria-label={label}
              value={typed}
              autoFocus
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setTyped(event.target.value)}
              className="min-w-48 flex-1"
            />
          )}
          <div className="flex justify-end gap-2">
            <Button onClick={close}>{t('tree.cancel')}</Button>
            <Button type="submit" tone="primary" disabled={tidy(typed) === value}>
              {t('sites.save')}
            </Button>
          </div>
        </form>
      ) : (
        value && (
          <p className={`text-sm whitespace-pre-line ${lines ? 'font-mono' : ''}`}>{value}</p>
        )
      )}
    </Headed>
  );
}

/** What an item's dialog holds while edited: every value as typed. */
type Values = Record<string, string | boolean>;

type Field = { key: string; label: string; invalid?: boolean; disabled?: boolean } & (
  | { kind: 'text'; options?: readonly (readonly [string, string])[]; secret?: boolean }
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
  inputs: (values: Values) => (Field | Field[])[];
  /** The values once `key` changed, defaults filled in where a field is still empty. */
  filled?: (values: Values, key: string) => Values;
  blank: () => Values;
  open: (item: T) => Values;
  close: (values: Values) => T;
  /** The table's columns, each named. */
  columns: MessageKey[];
  /** What the row shows in each column, the first being what opens the item. */
  row: (item: T) => ReactNode[];
  /** The list's search: its label, and what an item is found by. */
  search?: { label: MessageKey; of: (item: T) => string[] };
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
          <Input
            id={id}
            value={own}
            disabled={!found}
            list={list}
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={invalid || undefined}
            onChange={(event) => onChange(event.target.value ? prefix + event.target.value : '')}
            className={`min-w-0 flex-1 py-1.5 pr-2 font-mono ${invalid ? 'text-danger' : 'text-ink'}`}
            density="bare"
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

/** A list of the site: its items in a table, each added and edited in a dialog that saves the
 * site, and removed from its row, its menu or the rows chosen. */
function Items<T extends object>({
  kind,
  items,
  change,
  disabled,
  opening,
}: {
  kind: Kind<T>;
  items: T[];
  /** The list as it now stands, saved; `was` and `now` where one item was edited. */
  change: (items: T[], was?: T, now?: T) => Promise<unknown>;
  disabled?: boolean;
  /** An item opened at once, its dialog starting from `start`. */
  opening?: { item: T; start: T };
}) {
  const { t } = useI18n();
  const [edited, setEdited] = useState<{ item?: T; start?: T } | null>(opening ?? null);
  const [failed, setFailed] = useState<unknown>(null);
  const choice = useChoice(items.map(keyOf));
  const remove = (on: T[]) => {
    choice.choose([]);
    setFailed(null);
    change(items.filter((each) => !on.includes(each))).catch(setFailed);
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
      icon={Network}
      heading={t(kind.title)}
      action={
        <IconButton disabled={disabled} onClick={() => setEdited({})} label={t(kind.add)}>
          <Plus size={16} aria-hidden />
        </IconButton>
      }
    >
      {items.length > 0 && (
        <Wide>
          <ChoiceList
            items={items}
            idOf={keyOf}
            choice={choice}
            label={t(kind.title)}
            shape="table"
            className={table}
            head={
              <>
                {kind.columns.map((column) => (
                  <th key={column}>{t(column)}</th>
                ))}
                <th />
              </>
            }
            actions={actions}
            onRemove={remove}
            search={kind.search && { label: t(kind.search.label), of: kind.search.of }}
          >
            {(item, { opener, choosing }) => {
              const [what, ...rest] = kind.row(item);
              return (
                <>
                  <td>
                    <LinkButton
                      {...opener}
                      onClick={(event) => {
                        opener.onClick(event);
                        if (!event.defaultPrevented) setEdited({ item });
                      }}
                      className="font-medium"
                      inText
                    >
                      {what}
                    </LinkButton>
                  </td>
                  {rest.map((cell, at) => (
                    <td key={at}>{cell}</td>
                  ))}
                  <td className="pr-0! text-right whitespace-nowrap">
                    <ActionButtons actions={choosing ? [] : actions([item])} />
                  </td>
                </>
              );
            }}
          </ChoiceList>
        </Wide>
      )}
      {failed instanceof Error && <Refusal error={failed} />}
      {edited && (
        <ItemDialog
          heading={t(edited.item ? kind.title : kind.add)}
          kind={kind}
          item={edited.item}
          start={edited.start}
          onClose={() => setEdited(null)}
          onDone={(now) => {
            const was = edited.item;
            return change(
              was ? items.map((each) => (each === was ? now : each)) : [...items, now],
              was,
              now,
            ).then(() => setEdited(null));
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
  start,
  onClose,
  onDone,
}: {
  heading: string;
  kind: Kind<T>;
  item: T | undefined;
  /** What a new item starts from instead of the blank one. */
  seed?: T;
  /** What an item's fields start from instead of the item itself. */
  start?: T;
  onClose: () => void;
  /** Saves the item into the site, the dialog staying open with the reason if refused. */
  onDone: (item: T) => Promise<unknown>;
}) {
  const { t } = useI18n();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);
  const [values, setValues] = useState<Values>(() => {
    const from = start ?? item ?? seed;
    return from ? kind.open(from) : kind.blank();
  });
  const set = (key: string, value: string | boolean) =>
    setValues((given) => {
      const now = { ...given, [key]: value };
      return kind.filled ? kind.filled(now, key) : now;
    });
  const [opened] = useState(() => (item ? kind.open(item) : values));
  const invalid = kind
    .inputs(values)
    .flat()
    .some((input) => input.invalid);
  const unchanged = item !== undefined && same(values, opened);
  const fieldOf = (input: Field) => {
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
            secret={input.secret}
            invalid={input.invalid}
            disabled={input.disabled}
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
          setSaving(true);
          setFailed(null);
          onDone(kind.close(values)).catch((error: unknown) => {
            setSaving(false);
            setFailed(error);
          });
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
        {failed instanceof Error && <Refusal error={failed} />}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{t('tree.cancel')}</Button>
          <Button type="submit" tone="primary" disabled={invalid || unchanged || saving}>
            {t(item ? 'sites.save' : 'sites.addItem')}
          </Button>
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
  /** Saves the change into the site, with what followed it elsewhere in the site. */
  set: (change: Partial<SiteDoc>, followed?: string[]) => Promise<unknown>;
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
    columns: ['sites.machine', 'sites.priority'],
    row: (item) => [
      nameOf(item.computer),
      <span key="priority" className="tabular-nums">
        {formatNumber(Number(item.priority))}
      </span>,
    ],
  };
  return (
    <Items
      kind={kind}
      items={draft.machines}
      disabled={free.length === 0}
      change={(machines) => {
        const held = new Set(machines.map((each) => each.computer));
        return set({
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

function Ports({
  draft,
  set,
  nameOf,
  trunkTo,
}: Part & { nameOf: (id: string) => string; trunkTo?: { computer: string; mac: string } }) {
  const { t } = useI18n();
  const trunk =
    trunkTo &&
    draft.ports.find((each) => each.computer === trunkTo.computer && each.role === 'trunk');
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
            { key: 'vlan', label: t('sites.vlan'), kind: 'number', min: 0, max: 4094 } as const,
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
        const vlan = Number(text(values, 'vlan')) || 0;
        if (vlan) port.vlan = vlan;
        port.mode = text(values, 'mode') as SitePort['mode'];
        if (port.mode === 'static') {
          port.address = text(values, 'address');
          port.gateway = text(values, 'gateway');
          port.dns = words(text(values, 'dns'));
        }
      }
      return port;
    },
    columns: ['sites.machine', 'sites.role', 'sites.mac', 'sites.addressPrefix'],
    row: (item) => [
      nameOf(item.computer),
      t(`sites.role.${item.role}`),
      <span key="mac" className="font-mono text-xs">
        {item.mac}
      </span>,
      <span key="address" className="font-mono text-xs">
        {item.address ?? ''}
      </span>,
    ],
  };
  return (
    <Items
      kind={kind}
      items={draft.ports}
      disabled={draft.machines.length === 0}
      opening={trunk && trunkTo && { item: trunk, start: { ...trunk, mac: trunkTo.mac } }}
      change={(ports) => set({ ports })}
    />
  );
}

function Segments({ draft, set, nameOf }: Part & { nameOf: (id: string) => string }) {
  const { t, tCount, formatNumber } = useI18n();
  const machines = draft.machines.map((each) => each.computer);
  const kind: Kind<SiteSegment> = {
    title: 'sites.segments',
    add: 'sites.segment.add',
    inputs: (values) => {
      const subnet = text(values, 'subnet');
      const host = (key: string, label: string, offsets: number[]): Field => {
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
                            ? tCount('sites.dhcp.days', seconds / 86400)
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
    columns: ['sites.name', 'sites.vlan', 'sites.subnet', 'sites.trust', 'sites.dhcp'],
    row: (item) => [
      item.name,
      <span key="vlan" className="tabular-nums">
        {formatNumber(Number(item.vlan))}
      </span>,
      <span key="subnet" className="font-mono text-xs">
        {item.subnet}
      </span>,
      t(`sites.trust.${item.trust}`),
      item.dhcp ? (
        <span className="font-mono text-xs">
          {item.dhcp.from} – {item.dhcp.to}
        </span>
      ) : (
        ''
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
        // A segment given another subnet takes what it holds along, each at the same host.
        const before = was && network(was.subnet);
        const moves = new Map<string, Move>();
        const shifted = (address: string, name?: string) => {
          if (!before || !now || was.subnet === now.subnet || !within(address, was.subnet))
            return address;
          const to = hostAt(now.subnet, toNumber(address) - before.first);
          if (to) moves.set(address, { address: to, name });
          return to || address;
        };
        const devices = renamed(draft.devices).map((each) =>
          was && each.segment === (now ?? was).name && each.address
            ? { ...each, address: shifted(each.address, each.name) }
            : each,
        );
        for (const each of [...draft.floating, ...draft.witnesses])
          if (was && each.segment === was.name) shifted(each.address);
        const [follow, lines] = followed(
          { ...draft, floating: renamed(draft.floating), witnesses: renamed(draft.witnesses) },
          moves,
          t,
        );
        const devicesMoved = draft.devices.flatMap((each, at) =>
          devices[at].address !== each.address
            ? [`${t('sites.devices')} · ${each.name}: ${each.address} → ${devices[at].address}`]
            : [],
        );
        return set({ ...follow, segments, devices }, [...devicesMoved, ...lines]);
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

/** The addresses of a segment a device may take as its fixed one: the subnet's hosts but the
 * gateway's, the machines' own, the floating ones and the other devices', `own` among them; null
 * for a subnet too large to list (beyond /22), whose host part is written instead. An address in
 * the DHCP range is free as well: the machines never hand a device's fixed address to another,
 * and one holding it moves at its next renewal. */
function freeOn(draft: SiteDoc, name: string, own = ''): string[] | null {
  const segment = draft.segments.find((each) => each.name === name);
  const found = segment && network(segment.subnet);
  if (!segment || !found) return [];
  if (found.size > 1024) return null;
  const held = new Set([
    segment.gateway,
    ...Object.values(segment.addresses),
    ...draft.floating.map((each) => each.address),
    ...draft.devices.map((each) => each.address),
  ]);
  held.delete(own);
  const free: string[] = [];
  for (let at = 1; at < found.size - 1; at += 1) {
    const address = toAddress(found.first + at);
    if (!held.has(address)) free.push(address);
  }
  return free;
}

/** How a device's fixed address is chosen on `segment`: from its free addresses, or by the host
 * part where the subnet is too large to list them. */
function fixedInput(
  draft: SiteDoc,
  segment: string,
  own: string,
  label: string,
  t: (key: MessageKey) => string,
): Field {
  const free = freeOn(draft, segment, own);
  if (free === null) {
    const subnet = draft.segments.find((each) => each.name === segment)?.subnet ?? '';
    const taken = own !== '' && clashes(draft).has(own);
    return { key: 'address', label, kind: 'host', subnet, offered: [], invalid: taken };
  }
  const options = [['', t('sites.dynamic')] as const, ...free.map((each) => [each, each] as const)];
  if (own && !free.includes(own)) options.push([own, own]);
  return { key: 'address', label, kind: 'choice', options };
}

function deviceKind(draft: SiteDoc, t: (key: MessageKey) => string, own = ''): Kind<SiteDevice> {
  return {
    title: 'sites.devices',
    add: 'sites.device.add',
    inputs: (values) => [
      {
        key: 'title',
        label: t('sites.displayName'),
        kind: 'text',
        disabled: values.guest === true,
      },
      { key: 'name', label: t('sites.name'), kind: 'text', disabled: values.guest === true },
      { key: 'mac', label: t('sites.mac'), kind: 'text' },
      [
        {
          key: 'segment',
          label: t('sites.segment'),
          kind: 'choice',
          options: segmentChoices(draft),
        },
        fixedInput(draft, text(values, 'segment'), own, t('sites.fixedAddress'), t),
      ],
      { key: 'everywhere', label: t('sites.everywhere'), kind: 'check' },
    ],
    filled: (values, key) => {
      if (key !== 'segment') return values;
      const free = freeOn(draft, text(values, 'segment'), own);
      const address = text(values, 'address');
      const kept =
        free === null ? within(address, segmentOf(draft, values)) : free.includes(address);
      return kept ? values : { ...values, address: '' };
    },
    blank: () => ({
      title: '',
      name: '',
      mac: '',
      segment: draft.segments[0]?.name ?? '',
      address: '',
      everywhere: false,
    }),
    open: (item) => ({ ...item, title: item.title ?? '', guest: item.guest === true }),
    close: (values) => ({
      title: text(values, 'title'),
      name: text(values, 'name').toLowerCase(),
      mac: text(values, 'mac').toLowerCase(),
      segment: text(values, 'segment'),
      address: text(values, 'address'),
      everywhere: values.everywhere === true,
      guest: values.guest === true,
    }),
    columns: ['sites.name', 'sites.segment', 'sites.fixedAddress', 'sites.mac'],
    row: (item) => [item.name, item.segment, item.address, item.mac],
  };
}

const segmentOf = (draft: SiteDoc, values: Values) =>
  draft.segments.find((each) => each.name === text(values, 'segment'))?.subnet ?? '';

/** Where an address or a device's name moved: its new address, and the device holding it. */
type Move = { address: string; name?: string };

/** What of the site follows the moves: a publication, forward or DNS record that pointed at an
 * old address or name points at the device by its name, so that it follows it from then on; a
 * witness or floating address takes the new address. Each that followed is told as a line. */
function followed(
  draft: SiteDoc,
  moves: Map<string, Move>,
  t: (key: MessageKey) => string,
): [Partial<SiteDoc>, string[]] {
  const lines: string[] = [];
  const moved = (what: string, was: string, now: string | undefined) => {
    if (!now || now === was) return was;
    lines.push(`${what}: ${was} → ${now}`);
    return now;
  };
  const target = (what: string, was: string) => {
    const move = moves.get(was);
    return moved(what, was, move && (move.name || move.address));
  };
  const address = (what: string, was: string) => moved(what, was, moves.get(was)?.address);
  const change: Partial<SiteDoc> = {
    services: draft.services.map((each) => ({
      ...each,
      target: target(`${t('sites.services')} · ${each.name}`, each.target),
    })),
    forwards: draft.forwards.map((each) => ({
      ...each,
      target: target(
        `${t('sites.forwards')} · ${each.protocol.toUpperCase()} ${each.port}`,
        each.target,
      ),
    })),
    names: draft.names.map((each) => ({
      ...each,
      address: target(`${t('sites.names')} · ${each.name}`, each.address),
    })),
    witnesses: draft.witnesses.map((each) => ({
      ...each,
      address: address(t('sites.witnesses'), each.address),
    })),
    floating: draft.floating.map((each) => ({
      ...each,
      address: address(t('sites.floating'), each.address),
    })),
  };
  return [change, lines];
}

/** The devices changed, what pointed at an edited device's old name or address following it. */
function devicesChanged(
  draft: SiteDoc,
  devices: SiteDevice[],
  t: (key: MessageKey) => string,
  was?: SiteDevice,
  now?: SiteDevice,
): [Partial<SiteDoc>, string[]] {
  const moves = new Map<string, Move>();
  if (was && now && now.address) {
    if (was.name !== now.name) moves.set(was.name, { address: now.address, name: now.name });
    if (was.address && was.address !== now.address)
      moves.set(was.address, { address: now.address, name: now.name });
  }
  const [change, lines] = followed(draft, moves, t);
  return [{ ...change, devices }, lines];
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
      kind={deviceKind(draft, t, device?.address)}
      item={device}
      seed={seed}
      onClose={onClose}
      onDone={(now) =>
        set(
          ...devicesChanged(
            draft,
            device
              ? draft.devices.map((each) => (each === device ? now : each))
              : [...draft.devices, now],
            t,
            device,
            now,
          ),
        ).then(onClose)
      }
    />
  );
}

function Devices({ draft, set, site }: Part & { site?: number }) {
  const { t } = useI18n();
  const [segment, setSegment] = useState('');
  const [sort, setSort] = useState<DeviceColumn>('address');
  const [adding, setAdding] = useState<{ seed?: SiteDevice } | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  // By its MAC, which the site holds once, a row stays itself across a save.
  const choice = useChoice(draft.devices.map((each) => each.mac));
  const change = (devices: SiteDevice[], was?: SiteDevice, now?: SiteDevice) => {
    setFailed(null);
    set(...devicesChanged(draft, devices, t, was, now)).catch(setFailed);
  };
  const edit = (was: SiteDevice, patch: Partial<SiteDevice>) => {
    const now = { ...was, ...patch };
    change(
      draft.devices.map((each) => (each === was ? now : each)),
      was,
      now,
    );
  };
  // A guest's reservation goes with the address written into the guest, not from here.
  const remove = (on: SiteDevice[]) => {
    const gone = on.filter((each) => !each.from_guest);
    choice.choose([]);
    change(draft.devices.filter((each) => !gone.includes(each)));
  };
  const actions = (on: SiteDevice[]): RowAction[] => [
    {
      icon: Trash2,
      label: t('sites.delete'),
      disabled: on.every((each) => each.from_guest),
      onSelect: () => remove(on),
    },
  ];
  const shown = draft.devices
    .filter((device) => !segment || device.segment === segment)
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
  const taken = clashes(draft);
  return (
    <>
      {site !== undefined && <OnNetwork site={site} onAdd={(seed) => setAdding({ seed })} />}
      <Headed
        icon={Monitor}
        heading={t('sites.devices')}
        action={
          <IconButton
            disabled={draft.segments.length === 0}
            onClick={() => setAdding({})}
            label={t('sites.device.add')}
          >
            <Plus size={16} aria-hidden />
          </IconButton>
        }
      >
        {draft.devices.length > 0 && (
          <div className="@container">
            <ChoiceList
              items={shown}
              idOf={(device) => device.mac}
              choice={choice}
              label={t('sites.devices')}
              shape="table"
              className={`${table} ponistra-devices`}
              head={
                <>
                  {columns.map(([column, label]) => (
                    <SortHeader
                      key={column}
                      label={t(label)}
                      sorted={sort === column ? 'ascending' : undefined}
                      onSort={() => setSort(column)}
                    />
                  ))}
                  <th>{t('sites.everywhere')}</th>
                  <th />
                </>
              }
              actions={actions}
              onRemove={remove}
              search={{
                label: t('sites.search'),
                of: (device) => [device.title ?? '', device.name, device.address, device.mac],
                filters: (
                  <Picker
                    label={t('sites.segment')}
                    value={segment}
                    options={[['', t('sites.allSegments')], ...segmentChoices(draft)]}
                    onChange={setSegment}
                  />
                ),
              }}
            >
              {(device, { choosing }) => (
                <>
                  <td data-field="title" data-label={t('sites.displayName')}>
                    <CellText
                      label={`${t('sites.displayName')}: ${device.name}`}
                      value={device.title ?? ''}
                      disabled={device.guest}
                      onCommit={(title) => edit(device, { title })}
                    />
                  </td>
                  <td data-field="name" data-label={t('sites.name')}>
                    <CellText
                      label={`${t('sites.name')}: ${device.name}`}
                      value={device.name}
                      disabled={device.guest}
                      onCommit={(name) => edit(device, { name: name.toLowerCase() })}
                    />
                  </td>
                  <td data-field="address" data-label={t('sites.fixedAddress')}>
                    <FixedCell
                      draft={draft}
                      device={device}
                      disabled={device.from_guest}
                      invalid={taken.has(device.address)}
                      onCommit={(address) => edit(device, { address })}
                    />
                  </td>
                  <td data-field="mac" data-label={t('sites.mac')}>
                    <CellText
                      label={`${t('sites.mac')}: ${device.name}`}
                      value={device.mac}
                      disabled={device.from_guest}
                      onCommit={(mac) => edit(device, { mac: mac.toLowerCase() })}
                    />
                  </td>
                  <td data-field="segment" data-label={t('sites.segment')}>
                    <Select
                      density="small"
                      aria-label={`${t('sites.segment')}: ${device.name}`}
                      value={device.segment}
                      disabled={device.from_guest}
                      onChange={(event) => {
                        const segment = event.target.value;
                        const free = freeOn(draft, segment);
                        const subnet =
                          draft.segments.find((each) => each.name === segment)?.subnet ?? '';
                        const kept =
                          free === null
                            ? within(device.address, subnet)
                            : free.includes(device.address);
                        edit(device, { segment, address: kept ? device.address : '' });
                      }}
                      className="w-full min-w-0"
                    >
                      {segmentChoices(draft).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td data-field="access" data-label={t('sites.everywhere')}>
                    <Check
                      className="justify-center"
                      label={
                        <span className="sr-only">{`${t('sites.everywhere')}: ${device.name}`}</span>
                      }
                      checked={device.everywhere}
                      onChange={(everywhere) => edit(device, { everywhere })}
                    />
                  </td>
                  <td className="pr-0! text-right whitespace-nowrap">
                    <ActionButtons actions={choosing ? [] : actions([device])} />
                  </td>
                </>
              )}
            </ChoiceList>
          </div>
        )}
        {failed instanceof Error && <Refusal error={failed} />}
      </Headed>
      {adding && (
        <DeviceDialog draft={draft} set={set} seed={adding.seed} onClose={() => setAdding(null)} />
      )}
    </>
  );
}

/** A device's fixed address in its row, chosen among its segment's free ones. */
function FixedCell({
  draft,
  device,
  invalid,
  disabled,
  onCommit,
}: {
  draft: SiteDoc;
  device: SiteDevice;
  invalid: boolean;
  disabled?: boolean;
  onCommit: (address: string) => void;
}) {
  const { t } = useI18n();
  const label = `${t('sites.fixedAddress')}: ${device.name}`;
  const input = fixedInput(draft, device.segment, device.address, label, t);
  if (input.kind === 'host')
    return (
      <CellText
        label={label}
        invalid={invalid}
        disabled={disabled}
        value={device.address}
        onCommit={(address) => onCommit(address)}
      />
    );
  if (input.kind !== 'choice') return null;
  return (
    <Select
      density="small"
      aria-label={label}
      aria-invalid={invalid || undefined}
      disabled={disabled}
      value={device.address}
      onChange={(event) => onCommit(event.target.value)}
      className="w-full min-w-0"
    >
      {input.options.map(([value, text]) => (
        <option key={value} value={value}>
          {text}
        </option>
      ))}
    </Select>
  );
}

/** A cell's text, taken when it is left or Enter is pressed, so a half typed address or name
 * renames nothing on the way. */
function CellText({
  label,
  value,
  invalid,
  disabled,
  onCommit,
}: {
  label: string;
  value: string;
  invalid?: boolean;
  disabled?: boolean;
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
    <TextArea
      rows={1}
      spellCheck={false}
      aria-label={label}
      value={typed}
      onChange={(event) => setTyped(event.target.value.replace(/[\r\n]+/g, ' '))}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commit();
        }
        if (event.key === 'Escape') setTyped(value);
      }}
      aria-invalid={invalid || undefined}
      disabled={disabled}
      className="block field-sizing-content w-full min-w-0 resize-none px-2 py-1 text-sm [overflow-wrap:anywhere]"
    />
  );
}

/** The devices the site's computers have handed an address to or hear on the wire and the site
    does not know yet, as its map tells them, each with when it was last seen. */
function OnNetwork({ site, onAdd }: { site: number; onAdd: (device: SiteDevice) => void }) {
  const { t, formatDate } = useI18n();
  const map = useSiteMap(site, 'physical');
  const seen = (map.data?.nodes ?? [])
    .filter((each) => each.kind === 'stranger')
    .sort((a, b) =>
      (a.addresses?.[0] ?? '').localeCompare(b.addresses?.[0] ?? '', undefined, { numeric: true }),
    );
  if (seen.length === 0) return <NeighboursOutdated map={map.data} />;
  return (
    <Headed icon={Activity} heading={t('sites.online')}>
      <NeighboursOutdated map={map.data} />
      <ul aria-label={t('sites.online')} className="flex flex-col">
        {seen.map((each) => (
          <li key={each.id}>
            <SideButton
              className={`${networkRow} w-full`}
              onClick={() =>
                onAdd({
                  name: each.name,
                  mac: each.mac ?? '',
                  segment: each.segment ?? '',
                  address: '',
                  everywhere: false,
                })
              }
            >
              <span className="font-medium">{each.name || each.mac}</span>
              {each.segment && <span className="text-muted">{each.segment}</span>}
              {each.addresses?.map((address) => (
                <span key={address} className="text-muted tabular-nums">
                  {address}
                </span>
              ))}
              {each.name && each.mac && <span className="text-muted tabular-nums">{each.mac}</span>}
              {each.seen && (
                <time dateTime={each.seen} className="text-muted tabular-nums">
                  {formatDate(each.seen)}
                </time>
              )}
            </SideButton>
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
            {
              key: 'standby',
              label: t('sites.standby'),
              kind: 'text',
              options: targets(draft),
            } as const,
            ...(text(values, 'standby')
              ? [{ key: 'health', label: t('sites.health'), kind: 'text' } as const]
              : []),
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
      standby: '',
      health: '',
    }),
    open: (item) => ({
      ...item,
      port: String(item.port),
      standby: item.standby ?? '',
      health: item.health ?? '',
    }),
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
        standby: web ? text(values, 'standby') : '',
        health: web && text(values, 'standby') ? text(values, 'health') : '',
      };
    },
    columns: ['sites.publicName', 'sites.target', 'sites.port', 'sites.reach'],
    row: (item) => [
      item.name,
      <Target key="target" draft={draft} target={item.target} />,
      <span key="port" className="tabular-nums">
        {item.port}
      </span>,
      t(`sites.reach.${item.reach}`),
    ],
    search: {
      label: 'sites.search.services',
      of: (item) => [item.name, ...aimed(draft, item.target), String(item.port)],
    },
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
    columns: ['sites.protocol', 'sites.publicPort', 'sites.target', 'sites.targetPort'],
    row: (item) => [
      item.protocol.toUpperCase(),
      <span key="port" className="tabular-nums">
        {item.port}
      </span>,
      <Target key="target" draft={draft} target={item.target} />,
      <span key="targetPort" className="tabular-nums">
        {item.target_port ?? ''}
      </span>,
    ],
    search: {
      label: 'sites.search.forwards',
      of: (item) => [item.port, ...aimed(draft, item.target), String(item.target_port ?? '')],
    },
  };
  return <Items kind={kind} items={draft.forwards} change={(forwards) => set({ forwards })} />;
}

const DAY = 86_400_000;
// Faults warn at the same days (backend/apps/network/expiry.py).
const ENDS = {
  certificate: { warning: 14, critical: 3 },
  domain: { warning: 30, critical: 7 },
};

function Left({ expires, kind }: { expires: string; kind: keyof typeof ENDS }) {
  const { t, formatNumber } = useI18n();
  const [now] = useState(Date.now);
  const days = Math.floor((Date.parse(expires) - now) / DAY);
  const color =
    days <= ENDS[kind].critical
      ? 'text-danger'
      : days <= ENDS[kind].warning
        ? 'text-stopped'
        : 'text-accent';
  return (
    <span className={`whitespace-nowrap font-medium tabular-nums ${color}`}>
      {days < 0 ? t('sites.expiry.expired') : `${formatNumber(days)} d`}
    </span>
  );
}

function CertificateNames({ name, names }: { name: string; names: string[] }) {
  const { t, formatNumber } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const close = () => {
    setOpen(false);
    setQuery('');
  };
  if (!names.length || (names.length === 1 && names[0] === name)) return null;
  const matches = names.filter((each) => each.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <>
      <LinkButton className="text-xs" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {t('sites.names')} ({formatNumber(names.length)})
      </LinkButton>
      {open && (
        <Modal heading={name} onClose={close}>
          <SearchField
            label={t('sites.search.names')}
            value={query}
            onChange={setQuery}
            className="block"
          />
          <ul className="max-h-[45dvh] divide-y divide-line overflow-y-auto text-sm [overflow-wrap:anywhere]">
            {matches.map((item) => (
              <li className="py-2" key={item}>
                {item}
              </li>
            ))}
          </ul>
          {!matches.length && (
            <p role="status" className="text-sm text-muted">
              {t('find.none')}
            </p>
          )}
          <div className="flex justify-end">
            <Close />
          </div>
        </Modal>
      )}
    </>
  );
}

function expiryRows(data: SiteExpiry) {
  const rows = [
    ...(data.domain ? [{ ...data.domain, kind: 'domain' as const }] : []),
    ...data.certificates.map((each) => ({ ...each, kind: 'certificate' as const })),
  ];
  rows.sort(
    (a, b) =>
      (a.expires ? Date.parse(a.expires) : Infinity) -
      (b.expires ? Date.parse(b.expires) : Infinity),
  );
  return [...data.missing.map((each) => ({ ...each, kind: 'missing' as const })), ...rows];
}

/** What the site publishes and when each part ends: its domain's registration and the
 * certificates its machines hold. */
function Expiry({ site, nameOf }: { site: Site; nameOf: (id: string) => string }) {
  const { t, formatDate } = useI18n();
  const expiry = useSiteExpiry(site.id);
  const data: SiteExpiry | undefined = expiry.data;
  return (
    <Headed icon={ShieldCheck} heading={t('sites.expiry')}>
      {expiry.error && <Refusal error={expiry.error} />}
      {data && data.outdated.length > 0 && (
        <p role="alert" className="text-sm text-danger">
          {t('sites.expiry.outdated')}: {data.outdated.map(nameOf).join(', ')}
        </p>
      )}
      {data && data.unread.length > 0 && (
        <p role="alert" className="text-sm text-danger">
          {t('sites.expiry.unread')}: {data.unread.map(nameOf).join(', ')}
        </p>
      )}
      {data && (
        <div className="@container">
          <table
            className={`${table} [&_th:last-child]:pr-0 [&_td:last-child]:pr-0 [&_th:nth-child(n+3)]:text-right @max-lg:[&_tr]:grid @max-lg:[&_tr]:grid-cols-[minmax(0,1fr)_auto] @max-lg:[&_tr]:gap-x-2 @max-lg:[&_tr]:py-2 @max-lg:[&_td]:p-0 @max-lg:[&_th]:p-0`}
          >
            <thead>
              <tr>
                <th>{t('sites.publicName')}</th>
                <th className="@max-lg:sr-only">{t('sites.expiry.kind')}</th>
                <th>{t('sites.expiry.expires')}</th>
                <th className="@max-lg:sr-only">{t('sites.expiry.left')}</th>
              </tr>
            </thead>
            <tbody>
              {expiryRows(data).map((each) => {
                const domain = each.kind === 'domain';
                const detail = domain ? each.registrar : each.computers.map(nameOf).join(', ');
                return (
                  <tr key={`${each.kind}:${each.name}`}>
                    <td className="[overflow-wrap:anywhere]">
                      <div className="flex flex-wrap items-baseline gap-x-3">
                        <span className="font-medium">{each.name}</span>
                        {each.kind === 'certificate' && (
                          <CertificateNames name={each.name} names={each.serves} />
                        )}
                      </div>
                    </td>
                    <td className="[overflow-wrap:anywhere] @max-lg:col-start-1 @max-lg:row-start-2 @max-lg:text-xs @max-lg:text-muted">
                      {t(domain ? 'sites.expiry.domain' : 'sites.expiry.certificate')}
                      {detail && <span className="block text-xs text-muted">{detail}</span>}
                    </td>
                    {each.kind === 'missing' ? (
                      <td
                        colSpan={2}
                        className="text-right font-medium text-danger @max-lg:col-start-2 @max-lg:row-span-2 @max-lg:max-w-32"
                      >
                        {t('sites.expiry.missing')}
                      </td>
                    ) : each.expires ? (
                      <>
                        <td className="whitespace-nowrap text-right tabular-nums @max-lg:col-start-2 @max-lg:row-start-1">
                          <time dateTime={each.expires}>{formatDate(each.expires)}</time>
                        </td>
                        <td className="text-right @max-lg:col-start-2 @max-lg:row-start-2">
                          <Left expires={each.expires} kind={each.kind} />
                        </td>
                      </>
                    ) : (
                      <td
                        colSpan={2}
                        className="text-right text-muted @max-lg:col-start-2 @max-lg:row-span-2 @max-lg:max-w-32"
                      >
                        {t(`sites.expiry.error.${(domain && each.error) || 'no_expiry'}`)}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Headed>
  );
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
    columns: ['sites.name', 'sites.address'],
    row: (item) => [item.name, <Target key="address" draft={draft} target={item.address} />],
    search: {
      label: 'sites.search.names',
      of: (item) => [item.name, ...aimed(draft, item.address)],
    },
  };
  return <Items kind={kind} items={draft.names} change={(names) => set({ names })} />;
}

/** A target as its address and, where a device holds it, the device's name. */
function aimed(draft: SiteDoc, target: string): string[] {
  const device = draft.devices.find(
    (each) => each.name === target.toLowerCase() || (each.address && each.address === target),
  );
  return device ? [device.address || target, device.name] : [target];
}

function Target({ draft, target }: { draft: SiteDoc; target: string }) {
  const [address, name] = aimed(draft, target);
  return (
    <>
      <span className="font-mono text-xs">{address}</span>
      {name && <span className="ml-2 text-muted">{name}</span>}
    </>
  );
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
    columns: ['sites.address', 'sites.segment', 'sites.role'],
    row: (item) => [item.address, item.segment || 'WAN', t(`sites.float.${item.role}`)],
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
    columns: ['sites.address', 'sites.segment'],
    row: (item) => [item.address, item.segment || 'WAN'],
  };
  return <Items kind={kind} items={draft.witnesses} change={(witnesses) => set({ witnesses })} />;
}
