import { NeighboursOutdated } from './NeighboursOutdated';
import {
  Controls,
  getViewportForBounds,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewportStore,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import {
  Box as GuestIcon,
  Cable,
  CircleHelp,
  Globe,
  Monitor,
  Network,
  Router,
  Server,
  Unplug,
  Wifi,
  ArrowUpRight,
  Pencil,
  Plus,
  type LucideIcon,
} from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import { useNavigate } from 'react-router';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { Status, type State } from '../controls';
import { ContextMenuArea, MenuItem } from '../menu';
import { EquipmentDialog, EquipmentItems, type EquipmentAsked } from './equipment';
import { useMenuPress } from '../press';
import {
  refusalText,
  useSiteMap,
  type SiteMapNode,
  type SiteMapView as View,
  type SiteSegment,
  equipmentRefusal,
  managed,
} from './data';
import { laidOut, PAD, WIDTH, type Counted, type Drawn } from './siteLayout';

const STATES: Record<SiteMapNode['state'], [State, MessageKey] | null> = {
  ok: ['ok', 'sites.map.on'],
  warning: ['warning', 'machine.alert.warning'],
  critical: ['critical', 'machine.alert.critical'],
  off: ['off', 'sites.map.state.off'],
  unseen: ['off', 'sites.map.state.unseen'],
  unknown: null,
};
const ICONS: Record<SiteMapNode['kind'], LucideIcon> = {
  internet: Globe,
  upstream: Router,
  machine: Server,
  segment: Network,
  guest: GuestIcon,
  device: Monitor,
  stranger: CircleHelp,
  switch: Cable,
  ap: Wifi,
  unplaced: CircleHelp,
  offline: Unplug,
};
const KINDS: Record<SiteMapNode['kind'], MessageKey> = {
  internet: 'sites.map.internet',
  upstream: 'sites.map.upstream',
  machine: 'sites.machine',
  segment: 'sites.segment',
  guest: 'sites.map.guest',
  device: 'sites.map.device',
  stranger: 'sites.map.stranger',
  switch: 'sites.map.switch',
  ap: 'sites.map.ap',
  unplaced: 'sites.map.unplaced',
  offline: 'sites.map.offline',
};
const ROLES: Record<string, MessageKey> = {
  active: 'sites.map.role.active',
  standby: 'sites.map.role.standby',
  fenced: 'sites.map.role.fenced',
};

function Lines({ node, open, held, inSegment }: Drawn['data']) {
  const { t, formatNumber } = useI18n();
  const stood = STATES[node.state];
  const Icon = node.router ? Router : ICONS[node.kind];
  const title = node.name || t(KINDS[node.kind]);
  const kind = [
    node.router ? t('sites.map.router') : t(KINDS[node.kind]),
    node.role && ROLES[node.role] ? t(ROLES[node.role]) : '',
    node.kind === 'segment' ? `${t('sites.vlan')} ${formatNumber(node.vlan ?? 0)}` : '',
    node.subnet ?? '',
    node.model ?? '',
    inSegment ? '' : (node.network ?? ''),
    node.containers ? `${t('sites.map.containers')} ${formatNumber(node.containers)}` : '',
  ].filter((each) => each && each !== title);
  return (
    <>
      <span className="flex items-center gap-1.5 text-sm font-semibold">
        <Icon size={16} aria-hidden className="shrink-0 text-accent" />
        {stood && <Status state={stood[0]} size={14} label={t(stood[1])} />}
        <span className="min-w-0 flex-1 truncate">{title}</span>
      </span>
      {kind.length > 0 && <span className="truncate text-muted">{kind.join(' · ')}</span>}
      {held && <Held held={held} />}
      {open && <Details node={node} />}
    </>
  );
}

function Held({ held }: { held: Counted }) {
  const { t, formatNumber } = useI18n();
  return (
    <span className="flex items-center gap-1.5 text-muted">
      {t('sites.map.held').replace('{count}', formatNumber(held.all))}
      <span className="flex items-center gap-1">
        <Status state="ok" size={14} label={t('sites.map.on')} />
        {formatNumber(held.on)}
      </span>
      <span className="flex items-center gap-1">
        <Status state="off" size={14} label={t('sites.map.off')} />
        {formatNumber(held.off)}
      </span>
    </span>
  );
}

/** Where a card leads, in its menu on a long press: a machine's or guest's page, a device's
    dialog, a stranger made a device. */
function Leads({ node, act }: { node: SiteMapNode; act: () => void }) {
  const { t } = useI18n();
  const [icon, label]: [LucideIcon, MessageKey] = node.url
    ? [ArrowUpRight, 'sites.map.open']
    : node.kind === 'stranger'
      ? [Plus, 'sites.device.add']
      : [Pencil, 'sites.edit'];
  return <MenuItem icon={icon} label={t(label)} onSelect={act} />;
}

/** A card or frame: a press opens or closes it, a long press or right click opens its menu. */
function Card({
  data,
  className,
  style,
}: {
  data: Drawn['data'];
  className: string;
  style: CSSProperties;
}) {
  const press = useMenuPress();
  // A long press ends in a click, which must not open or close the card as well.
  const menued = useRef(false);
  const card = (
    <div
      {...press}
      onPointerDown={(event) => {
        menued.current = false;
        press.onPointerDown(event);
      }}
      onClickCapture={(event) => {
        if (menued.current) event.stopPropagation();
        menued.current = false;
      }}
      className={`${className} cursor-pointer select-none [-webkit-touch-callout:none] ${data.node.via?.ssid ? 'border-dashed' : ''}`}
      style={style}
      aria-expanded={data.open}
    >
      <Handle type="target" position={Position.Left} className="invisible" />
      <Lines {...data} />
      <Handle type="source" position={Position.Right} className="invisible" />
    </div>
  );
  if (!data.act && !data.ask) return card;
  return (
    <ContextMenuArea
      items={
        <>
          {data.act && <Leads node={data.node} act={data.act} />}
          {data.ask && <EquipmentItems node={data.node} ask={data.ask} />}
        </>
      }
      onOpen={() => {
        menued.current = true;
      }}
    >
      {card}
    </ContextMenuArea>
  );
}

function Details({ node }: { node: SiteMapNode }) {
  const { t, formatNumber, formatDate } = useI18n();
  return (
    <>
      {node.wan && (
        <span className="truncate font-mono">
          {node.wan} <span className="font-sans text-muted">{t('sites.role.wan')}</span>
        </span>
      )}
      {node.addresses?.map((each) => (
        <span key={each} className="truncate font-mono">
          {each}
        </span>
      ))}
      {node.floating?.map((each) => (
        <span key={each} className="truncate font-mono">
          {each} <span className="font-sans text-muted">{t('sites.map.floating')}</span>
        </span>
      ))}
      {node.mac && <span className="truncate font-mono text-muted">{node.mac}</span>}
      {node.via && (
        <span className="truncate text-muted">
          {[
            node.via.name,
            node.via.port != null ? `${t('sites.map.port')} ${formatNumber(node.via.port)}` : '',
            node.via.ssid ?? '',
            node.via.signal != null ? `${formatNumber(node.via.signal)} dBm` : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      )}
      {node.seen && (
        <span className="truncate text-muted">
          {t('sites.map.seen')} {formatDate(node.seen)}
        </span>
      )}
    </>
  );
}

function Box({ data }: NodeProps<Drawn>) {
  return (
    <Card
      data={data}
      className="ponistra-card flex flex-col px-2 py-1 text-xs text-ink hover:bg-hover"
      style={{ width: WIDTH }}
    />
  );
}

function Frame({ data }: NodeProps<Drawn>) {
  return (
    <Card
      data={data}
      className="flex size-full flex-col rounded-2xl border border-accent/30 bg-accent/5 py-1 text-xs text-ink"
      style={{ paddingInline: PAD }}
    />
  );
}

const TYPES = { site: Box, frame: Frame };
const FIT = { padding: 0.04, maxZoom: 1 };

/** Fits the picture into the view again whenever its cards open or close, the segment or the data
    changes, or the view's size does. By the layout's own bounds: React Flow's fitView fits the nodes
    as last measured, which left a frame that had just opened cut off. */
function Refit({ width, height }: { width: number; height: number }) {
  const { setViewport } = useReactFlow();
  const wide = useViewportStore((state) => state.width);
  const high = useViewportStore((state) => state.height);
  useEffect(() => {
    if (wide && high)
      void setViewport(
        getViewportForBounds(
          { x: 0, y: 0, width, height },
          wide,
          high,
          0.1,
          FIT.maxZoom,
          FIT.padding,
        ),
      );
  }, [wide, high, width, height, setViewport]);
  return null;
}

/** The height from the element's top to the window's bottom, kept as the window resizes. */
function useRest(ref: RefObject<HTMLDivElement | null>, shown: boolean) {
  const [high, setHigh] = useState(0);
  useLayoutEffect(() => {
    const measure = () => {
      const top = (ref.current?.getBoundingClientRect().top ?? 0) + window.scrollY;
      setHigh(Math.max(256, window.innerHeight - top - 16));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [ref, shown]);
  return high;
}

/** The site's network as a picture of closed cards, a press opening one's details; its icon opens a
    machine or guest where it is managed, a device of the site as on Devices, and makes a stranger a
    device. */
export function SiteMapView({
  site,
  onDevice,
  onStranger,
  segments,
  segment = '',
  view = 'physical',
}: {
  site: number;
  onDevice: (mac: string) => void;
  onStranger: (node: SiteMapNode) => void;
  /** The site's segments, which a switch's port is put into. */
  segments: SiteSegment[];
  /** The one segment shown, all of them when empty. */
  segment?: string;
  /** The wiring, or the segments and what stands in each. */
  view?: View;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const map = useSiteMap(site, view);
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const drawn = useMemo(
    () => (map.data ? laidOut(map.data, open, segment) : null),
    [map.data, open, segment],
  );
  const high = useRest(box, !!drawn);
  const [asked, setAsked] = useState<{ id: string; what: EquipmentAsked } | null>(null);
  const [failed, setFailed] = useState<Error | null>(null);
  const equipment = asked && map.data?.nodes.find((each) => each.id === asked.id);
  const acted = (node: SiteMapNode) => {
    if (node.url) return () => void navigate(node.url!);
    if ((node.kind === 'device' || node.known) && node.mac) return () => onDevice(node.mac!);
    if (node.kind === 'stranger') return () => onStranger(node);
    return undefined;
  };
  if (map.error)
    return (
      <p role="alert" className="text-sm text-danger">
        {refusalText(map.error, t)}
      </p>
    );
  if (!drawn) return <p className="text-sm text-muted">{t('computers.loading')}</p>;
  return (
    <>
      <NeighboursOutdated map={map.data} />
      {failed && (
        <p role="alert" className="text-sm text-danger">
          {equipmentRefusal(failed, t)}
        </p>
      )}
      {asked && equipment && managed(equipment) && (
        <EquipmentDialog
          site={site}
          node={equipment}
          asked={asked.what}
          segments={segments}
          onFailed={setFailed}
          onClose={() => setAsked(null)}
        />
      )}
      <div
        ref={box}
        className="ponistra-card w-full overflow-hidden"
        style={{ height: high }}
        aria-label={t('sites.tab.map')}
      >
        <ReactFlowProvider>
          <ReactFlow
            nodes={drawn.nodes.map((each) => ({
              ...each,
              data: {
                ...each.data,
                act: acted(each.data.node),
                ask: managed(each.data.node)
                  ? (what: EquipmentAsked) => {
                      setFailed(null);
                      setAsked({ id: each.id, what });
                    }
                  : undefined,
              },
            }))}
            edges={drawn.edges}
            nodeTypes={TYPES}
            defaultEdgeOptions={{ type: 'smoothstep' }}
            fitView
            fitViewOptions={FIT}
            minZoom={0.1}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={false}
            zoomOnScroll={false}
            preventScrolling={false}
            onNodeClick={(_, { id, parentId }) =>
              !parentId &&
              setOpen((was) => {
                const now = new Set(was);
                if (!now.delete(id)) now.add(id);
                return now;
              })
            }
          >
            <Controls showInteractive={false} />
            <Refit width={drawn.width} height={drawn.height} />
          </ReactFlow>
        </ReactFlowProvider>
      </div>
    </>
  );
}
