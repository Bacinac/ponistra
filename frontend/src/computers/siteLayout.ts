import type { Edge, Node } from '@xyflow/react';
import type { EquipmentAsked } from './equipment';
import type { SiteMap, SiteMapNode } from './data';

export const WIDTH = 200;
const LINE = 16;
// Inside a frame: its padding, the gap between what stands on it, and how many abreast.
export const PAD = 12;
const GAP = 12;
const COLUMNS = 3;
// What holds what stands or hangs on it and on nothing else in a frame; a segment is one even empty.
const FRAMES = new Set<SiteMapNode['kind']>([
  'segment',
  'switch',
  'ap',
  'machine',
  'unplaced',
  'offline',
]);

export interface Counted {
  all: number;
  on: number;
  off: number;
}

export type Drawn = Node<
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
