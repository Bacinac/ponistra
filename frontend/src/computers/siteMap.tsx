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
  type Edge,
  type Node,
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
import {
  EquipmentDialog,
  EquipmentItems,
  equipmentRefusal,
  managed,
  type EquipmentAsked,
} from './equipment';
import { useMenuPress } from '../press';
import {
  refusalText,
  useSiteMap,
  type SiteMap,
  type SiteMapNode,
  type SiteMapView as View,
  type SiteSegment,
} from './data';

const WIDTH = 200;
const LINE = 16;
// Inside a frame: its padding, the gap between what stands on it, and how many abreast.
const PAD = 12;
const GAP = 12;
const COLUMNS = 3;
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
// What holds what stands or hangs on it and on nothing else in a frame; a segment is one even empty.
const FRAMES = new Set<SiteMapNode['kind']>([
  'segment',
  'switch',
  'ap',
  'machine',
  'unplaced',
  'offline',
]);
const ROLES: Record<string, MessageKey> = {
  active: 'sites.map.role.active',
  standby: 'sites.map.role.standby',
  fenced: 'sites.map.role.fenced',
};

interface Counted {
  all: number;
  on: number;
  off: number;
}

type Drawn = Node<
  {
    node: SiteMapNode;
    open: boolean;
    act?: () => void;
    /** What a managed switch or access point is asked from its menu. */
    ask?: (what: EquipmentAsked) => void;
    held?: Counted;
    /** In its segment's frame, where its segment goes without saying. */
    inSegment?: boolean;
  },
  'site' | 'frame'
>;

const ON = new Set<SiteMapNode['state']>(['ok', 'warning', 'critical']);
const OFF = new Set<SiteMapNode['state']>(['off', 'unseen']);

// Closed, a card tells its name and kind; open, its addresses, MAC and what it hangs on too.
const height = (node: SiteMapNode, open: boolean) =>
  8 +
  LINE *
    (2 +
      (open
        ? (node.wan ? 1 : 0) +
          (node.addresses?.length ?? 0) +
          (node.floating?.length ?? 0) +
          (node.mac ? 1 : 0) +
          (node.via ? 1 : 0) +
          (node.seen ? 1 : 0)
        : 0));

const SEGMENTED = new Set<SiteMapNode['kind']>(['device', 'stranger', 'guest']);

/** Only the chosen segment and what stands in it, the switches, access points and machines staying;
    what a holder holds ordered by segment. */
function chosen(map: SiteMap, segment: string): SiteMap {
  const order = new Map(
    map.nodes.filter((node) => node.kind === 'segment').map((node, at) => [node.name, at]),
  );
  const kept = map.nodes.filter((node) =>
    !segment
      ? true
      : node.kind === 'segment'
        ? node.name === segment
        : !SEGMENTED.has(node.kind) || node.network === segment,
  );
  const ids = new Set(kept.map((node) => node.id));
  const rank = (node: SiteMapNode) =>
    SEGMENTED.has(node.kind) ? (order.get(node.network ?? '') ?? order.size) : -1;
  return {
    ...map,
    nodes: kept
      .map((node, at) => ({ node, at }))
      .sort((one, other) => rank(one.node) - rank(other.node) || one.at - other.at)
      .map(({ node }) => node),
    edges: map.edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target)),
  };
}

// Between the columns of the picture, and between neighbours in one.
const RANKS = 48;
const NEIGHBOURS = 24;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A tree laid out left to right by hand, so its main line stays straight: each node's child with
    the deepest subtree stands level with it, the others in turn above and below, on the side that
    is shorter yet. Columns are as wide as their widest node; a node reached twice stays where it was
    reached first, and what nothing leads to stands below as a tree of its own. Boxes by centre. */
export function tree(
  given: { id: string; width: number; height: number }[],
  links: [string, string][],
): Map<string, Box> {
  const sized = new Map(given.map((each) => [each.id, each]));
  const led = new Set(links.map(([, target]) => target));
  // Breadth first, so each node stands in the column nearest the root; a ring nothing leads into
  // starts where it is first met.
  const children = new Map<string, string[]>(given.map((each) => [each.id, []]));
  const depth = new Map<string, number>();
  const roots: string[] = [];
  for (const root of [
    ...given.filter((each) => !led.has(each.id)).map((each) => each.id),
    ...given.map((each) => each.id),
  ]) {
    if (depth.has(root)) continue;
    roots.push(root);
    depth.set(root, 0);
    const queue = [root];
    while (queue.length) {
      const id = queue.shift()!;
      for (const [source, target] of links)
        if (source === id && sized.has(target) && !depth.has(target)) {
          depth.set(target, depth.get(id)! + 1);
          children.get(id)!.push(target);
          queue.push(target);
        }
    }
  }
  const deep = new Map<string, number>();
  const deepest = (id: string): number => {
    if (!deep.has(id)) deep.set(id, 1 + Math.max(0, ...children.get(id)!.map(deepest)));
    return deep.get(id)!;
  };
  const offset = new Map<string, number>();
  const reach = new Map<string, { up: number; down: number }>();
  const place = (id: string): { up: number; down: number } => {
    const half = sized.get(id)!.height / 2;
    const kids = children.get(id)!;
    if (!kids.length) {
      reach.set(id, { up: half, down: half });
      return reach.get(id)!;
    }
    const middle = kids.reduce((best, each) => (deepest(each) > deepest(best) ? each : best));
    let { up, down } = place(middle);
    offset.set(middle, 0);
    for (const kid of kids) {
      if (kid === middle) continue;
      const own = place(kid);
      if (up <= down) {
        offset.set(kid, -(up + NEIGHBOURS + own.down));
        up += NEIGHBOURS + own.down + own.up;
      } else {
        offset.set(kid, down + NEIGHBOURS + own.up);
        down += NEIGHBOURS + own.up + own.down;
      }
    }
    reach.set(id, { up: Math.max(half, up), down: Math.max(half, down) });
    return reach.get(id)!;
  };
  const columns: number[] = [];
  for (const [id, at] of depth) columns[at] = Math.max(columns[at] ?? 0, sized.get(id)!.width);
  const lefts = columns.map((_, at) =>
    columns.slice(0, at).reduce((sum, each) => sum + each + RANKS, 0),
  );
  const boxes = new Map<string, Box>();
  const set = (id: string, y: number) => {
    const { width, height } = sized.get(id)!;
    boxes.set(id, { x: lefts[depth.get(id)!] + width / 2, y, width, height });
    for (const kid of children.get(id)!) set(kid, y + offset.get(kid)!);
  };
  let bottom = 0;
  for (const root of roots) {
    const { up, down } = place(root);
    set(root, bottom + up);
    bottom += up + down + NEIGHBOURS;
  }
  return boxes;
}

/** The map laid out left to right, from the internet to the segments or the switches, each a frame
    holding what stands or hangs on it in rows, so that many devices grow down and not into one
    column. */
export function laidOut(
  given: SiteMap,
  open: ReadonlySet<string> = new Set(),
  segment = '',
): {
  nodes: Drawn[];
  edges: Edge[];
  width: number;
  height: number;
} {
  const map = chosen(given, segment);
  const kinds = new Map(map.nodes.map((node) => [node.id, node.kind]));
  const sources = new Set(map.edges.map((edge) => edge.source));
  const on = new Map<string, string>();
  for (const edge of map.edges)
    if (FRAMES.has(kinds.get(edge.source)!) && !sources.has(edge.target))
      on.set(edge.target, edge.source);
  const wireless = new Set(map.nodes.filter((node) => node.via?.ssid).map((node) => node.id));
  const held = (holder: string) => map.nodes.filter((node) => on.get(node.id) === holder);
  // A holder is closed until pressed, telling only how many stand on it and how many are on.
  const frames = new Map(
    map.nodes
      .filter((node) => node.kind === 'segment' || held(node.id).length > 0)
      .map((holder) => {
        const members = held(holder.id);
        const counted = {
          all: members.length,
          on: members.filter((each) => ON.has(each.state)).length,
          off: members.filter((each) => OFF.has(each.state)).length,
        };
        const shut = height(holder, false) + LINE;
        if (!open.has(holder.id))
          return [
            holder.id,
            { members: [], counted, columns: 1, tops: [], top: 0, shut, width: 0, height: 0 },
          ];
        const columns = Math.min(COLUMNS, Math.max(members.length, 1));
        // Each row as high as its highest card.
        const rows: number[] = [];
        members.forEach((member, at) => {
          const row = Math.floor(at / columns);
          rows[row] = Math.max(rows[row] ?? 0, height(member, true));
        });
        const tops = rows.map((_, row) =>
          rows.slice(0, row).reduce((sum, each) => sum + each + GAP, 0),
        );
        const top = height(holder, true) + LINE + PAD;
        return [
          holder.id,
          {
            members,
            counted,
            columns,
            tops,
            top,
            shut: 0,
            width: 2 * PAD + columns * WIDTH + (columns - 1) * GAP,
            height:
              top + rows.reduce((sum, each) => sum + each + GAP, 0) + (rows.length ? PAD - GAP : 0),
          },
        ];
      }),
  );
  // The active router stands on the line from the internet to the switch; the others are laid out
  // apart and drawn above it, their lines a bypass around it.
  const active = map.nodes.find((node) => node.router && node.role === 'active');
  const aside = new Set(
    active ? map.nodes.filter((node) => node.router && node !== active).map((node) => node.id) : [],
  );
  const size = (node: SiteMapNode) => {
    const frame = frames.get(node.id);
    return frame?.shut
      ? { width: WIDTH, height: frame.shut }
      : frame
        ? { width: frame.width, height: frame.height }
        : { width: WIDTH, height: height(node, open.has(node.id)) };
  };
  const laid = map.nodes.filter((node) => !on.has(node.id) && !aside.has(node.id));
  const fed = new Set(
    map.edges.filter((edge) => !aside.has(edge.source)).map((edge) => edge.target),
  );
  const links: [string, string][] = [];
  for (const edge of map.edges) {
    if (on.has(edge.target) || aside.has(edge.target)) continue;
    if (!aside.has(edge.source)) links.push([edge.source, edge.target]);
    // What only a router aside leads to is laid out behind the active one.
    else if (!fed.has(edge.target)) links.push([active!.id, edge.target]);
  }
  const box = tree(
    laid.map((node) => ({ id: node.id, ...size(node) })),
    links,
  );
  if (active) {
    const { x, y, width } = box.get(active.id)!;
    let top = Math.min(
      ...[...box.values()]
        .filter((each) => each.x - each.width / 2 === x - width / 2)
        .map((each) => each.y - each.height / 2),
      y,
    );
    for (const node of map.nodes.filter((each) => aside.has(each.id))) {
      const { width: wide, height: high } = size(node);
      top -= 2 * GAP + high;
      box.set(node.id, {
        width: wide,
        height: high,
        x: x - width / 2 + wide / 2,
        y: top + high / 2,
      });
    }
  }
  const nodes: Drawn[] = [];
  for (const node of map.nodes) {
    if (on.has(node.id)) continue;
    const { x, y, width, height: high } = box.get(node.id)!;
    const frame = frames.get(node.id);
    const wide = frame && !frame.shut;
    nodes.push({
      id: node.id,
      type: wide ? 'frame' : 'site',
      position: { x: x - width / 2, y: y - high / 2 },
      data: { node, open: open.has(node.id), held: frame?.counted },
      ...(wide && { style: { width, height: high } }),
    });
    // React Flow needs a parent before its children.
    frame?.members.forEach((member, at) =>
      nodes.push({
        id: member.id,
        type: 'site',
        parentId: node.id,
        extent: 'parent',
        position: {
          x: PAD + (at % frame.columns) * (WIDTH + GAP),
          y: frame.top + frame.tops[Math.floor(at / frame.columns)],
        },
        data: { node: member, open: true, inSegment: node.kind === 'segment' },
      }),
    );
  }
  // The picture's bounds, a router drawn above the rest taken in, moved to start at the origin.
  const placed = nodes.filter((each) => !each.parentId);
  if (!placed.length) return { nodes, edges: [], width: WIDTH, height: WIDTH };
  const left = Math.min(...placed.map((each) => each.position.x));
  const upper = Math.min(...placed.map((each) => each.position.y));
  const right = Math.max(...placed.map((each) => each.position.x + box.get(each.id)!.width));
  const bottom = Math.max(...placed.map((each) => each.position.y + box.get(each.id)!.height));
  for (const each of placed)
    each.position = { x: each.position.x - left, y: each.position.y - upper };
  return {
    nodes,
    edges: map.edges
      .filter((edge) => !on.has(edge.target))
      .map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        ...(wireless.has(edge.target) && { style: { strokeDasharray: '4 4' } }),
      })),
    width: right - left,
    height: bottom - upper,
  };
}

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
