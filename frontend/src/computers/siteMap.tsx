import dagre from '@dagrejs/dagre';
import {
  Controls,
  Handle,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { useMemo } from 'react';
import { useNavigate } from 'react-router';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { StateDot, type Dot } from '../machines/Line';
import { refusalText, useSiteMap, type SiteMap, type SiteMapNode } from './data';

const WIDTH = 200;
const LINE = 16;
// Inside a frame: its padding, the gap between what stands on it, and how many abreast.
const PAD = 12;
const GAP = 12;
const COLUMNS = 3;
const DOTS: Record<SiteMapNode['state'], Dot | null> = {
  ok: 'on',
  warning: 'stopped',
  critical: 'bad',
  off: 'off',
  unseen: 'off',
  unknown: null,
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
};
// What holds what stands or hangs on it and on nothing else in a frame; a segment is one even empty.
const FRAMES = new Set<SiteMapNode['kind']>(['segment', 'switch', 'ap', 'machine']);
const ROLES: Record<string, MessageKey> = {
  active: 'sites.map.role.active',
  standby: 'sites.map.role.standby',
  fenced: 'sites.map.role.fenced',
};

type Drawn = Node<{ node: SiteMapNode }, 'site' | 'frame'>;

const height = (node: SiteMapNode) =>
  8 +
  LINE *
    (2 +
      (node.wan ? 1 : 0) +
      (node.addresses?.length ?? 0) +
      (node.floating?.length ?? 0) +
      (node.mac ? 1 : 0) +
      (node.via ? 1 : 0));

/** The map laid out left to right, from the internet to the segments or the switches, each a frame
    holding what stands or hangs on it in rows, so that many devices grow down and not into one
    column. */
export function laidOut(map: SiteMap): {
  nodes: Drawn[];
  edges: Edge[];
  width: number;
  height: number;
} {
  const kinds = new Map(map.nodes.map((node) => [node.id, node.kind]));
  const sources = new Set(map.edges.map((edge) => edge.source));
  const on = new Map<string, string>();
  for (const edge of map.edges)
    if (FRAMES.has(kinds.get(edge.source)!) && !sources.has(edge.target))
      on.set(edge.target, edge.source);
  const held = (holder: string) => map.nodes.filter((node) => on.get(node.id) === holder);
  const frames = new Map(
    map.nodes
      .filter((node) => node.kind === 'segment' || held(node.id).length > 0)
      .map((holder) => {
        const members = held(holder.id);
        const columns = Math.min(COLUMNS, Math.max(members.length, 1));
        const cell = Math.max(0, ...members.map(height));
        const rows = Math.ceil(members.length / columns);
        return [
          holder.id,
          {
            members,
            columns,
            cell,
            top: height(holder) + PAD,
            width: 2 * PAD + columns * WIDTH + (columns - 1) * GAP,
            height: height(holder) + PAD + rows * (cell + GAP) + (rows ? PAD : 0),
          },
        ];
      }),
  );
  const graph = new dagre.graphlib.Graph();
  graph.setGraph({ rankdir: 'LR', nodesep: 24, ranksep: 48 });
  graph.setDefaultEdgeLabel(() => ({}));
  for (const node of map.nodes) {
    if (on.has(node.id)) continue;
    const frame = frames.get(node.id);
    graph.setNode(node.id, frame ?? { width: WIDTH, height: height(node) });
  }
  for (const edge of map.edges) if (!on.has(edge.target)) graph.setEdge(edge.source, edge.target);
  dagre.layout(graph);
  const nodes: Drawn[] = [];
  for (const node of map.nodes) {
    if (on.has(node.id)) continue;
    const { x, y, width, height: high } = graph.node(node.id);
    const frame = frames.get(node.id);
    nodes.push({
      id: node.id,
      type: frame ? 'frame' : 'site',
      position: { x: x - width / 2, y: y - high / 2 },
      data: { node },
      ...(frame && { style: { width, height: high } }),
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
          y: frame.top + Math.floor(at / frame.columns) * (frame.cell + GAP),
        },
        data: { node: member },
      }),
    );
  }
  const whole = graph.graph();
  return {
    nodes,
    edges: map.edges
      .filter((edge) => !on.has(edge.target))
      .map((edge) => ({ id: edge.id, source: edge.source, target: edge.target })),
    width: whole.width ?? WIDTH,
    height: whole.height ?? WIDTH,
  };
}

const opens = (node: SiteMapNode) =>
  !!node.url || node.kind === 'device' || !!node.known || node.kind === 'stranger';

function Lines({ node }: { node: SiteMapNode }) {
  const { t, formatNumber } = useI18n();
  const dot = DOTS[node.state];
  const title = node.name || t(KINDS[node.kind]);
  const kind = [
    node.router ? t('sites.map.router') : t(KINDS[node.kind]),
    node.role && ROLES[node.role] ? t(ROLES[node.role]) : '',
    node.kind === 'segment' ? `${t('sites.vlan')} ${formatNumber(node.vlan ?? 0)}` : '',
    node.subnet ?? '',
    node.model ?? '',
    node.network ?? '',
    node.containers ? `${t('sites.map.containers')} ${formatNumber(node.containers)}` : '',
  ].filter((each) => each && each !== title);
  return (
    <>
      <span className="flex items-center gap-1.5 text-sm font-semibold">
        {dot && <StateDot state={dot} />}
        <span className="truncate">{title}</span>
      </span>
      {kind.length > 0 && <span className="truncate text-muted">{kind.join(' · ')}</span>}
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
    </>
  );
}

function Box({ data: { node } }: NodeProps<Drawn>) {
  return (
    <div
      className={`flex flex-col rounded-lg border border-line bg-raised px-2 py-1 text-xs text-ink ${opens(node) ? 'cursor-pointer hover:bg-hover' : ''}`}
      style={{ width: WIDTH }}
    >
      <Handle type="target" position={Position.Left} className="invisible" />
      <Lines node={node} />
      <Handle type="source" position={Position.Right} className="invisible" />
    </div>
  );
}

function Frame({ data: { node } }: NodeProps<Drawn>) {
  return (
    <div
      className={`flex size-full flex-col rounded-xl border border-line bg-panel py-1 text-xs text-ink ${opens(node) ? 'cursor-pointer' : ''}`}
      style={{ paddingInline: PAD }}
    >
      <Handle type="target" position={Position.Left} className="invisible" />
      <Lines node={node} />
      <Handle type="source" position={Position.Right} className="invisible" />
    </div>
  );
}

const TYPES = { site: Box, frame: Frame };
// The frame around the picture, beside React Flow's own padding of the fitted view.
const FRAME = 48;

/** The site's network as a picture: a machine or guest opens where it is managed, a device of the
    site opens as on Devices, a stranger becomes a device. */
export function SiteMapView({
  site,
  onDevice,
  onStranger,
}: {
  site: number;
  onDevice: (mac: string) => void;
  onStranger: (node: SiteMapNode) => void;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const map = useSiteMap(site);
  const drawn = useMemo(() => (map.data ? laidOut(map.data) : null), [map.data]);
  if (map.error)
    return (
      <p role="alert" className="text-sm text-danger">
        {refusalText(map.error, t)}
      </p>
    );
  if (!drawn) return <p className="text-sm text-muted">{t('computers.loading')}</p>;
  const width = drawn.width + FRAME;
  const high = drawn.height + FRAME;
  return (
    // As wide as the page allows and as high as the picture then is, so the page scrolls it.
    <div
      className="min-h-64 rounded-lg border border-line"
      style={{ width: `min(100%, ${width}px)`, aspectRatio: `${width} / ${high}` }}
      aria-label={t('sites.tab.map')}
    >
      <ReactFlow
        nodes={drawn.nodes}
        edges={drawn.edges}
        nodeTypes={TYPES}
        defaultEdgeOptions={{ type: 'smoothstep' }}
        fitView
        fitViewOptions={{ padding: 0.02, maxZoom: 1 }}
        minZoom={0.1}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        zoomOnScroll={false}
        preventScrolling={false}
        onNodeClick={(_, { data: { node } }) => {
          if (node.url) void navigate(node.url);
          else if ((node.kind === 'device' || node.known) && node.mac) onDevice(node.mac);
          else if (node.kind === 'stranger') onStranger(node);
        }}
      >
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
