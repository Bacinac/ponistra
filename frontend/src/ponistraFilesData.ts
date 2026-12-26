import type { FileEntry, SavedFile } from './files';
import type { MessageKey } from './i18n/hr';
import { EDITABLE } from './image/edits';
import { covers, kindOf, type ListedNode, type Role, type TreeNode } from './tree';
import { savedName } from './upload';

/** The places of Ponistra's own tree Files shows: the three trees, what the user shared, the
 * favourites and the boards, each listing nodes the rest of a path goes down from. */
export type Root = 'mine' | 'company' | 'shared' | 'sharing' | 'favourites' | 'boards';

export const ROOTS: Root[] = ['mine', 'company', 'shared', 'sharing', 'favourites', 'boards'];

export const rootKey = (root: Root) => `ponistra:${root}`;

export const ROOT_LISTS: Record<Root, string> = {
  mine: '/api/nodes',
  company: '/api/nodes/company',
  shared: '/api/nodes/shared',
  sharing: '/api/nodes/shared?by=me',
  favourites: '/api/nodes/favourites',
  boards: '/api/nodes/boards',
};

export const EMPTY: Record<Root, MessageKey> = {
  mine: 'tree.empty',
  company: 'tree.companyEmpty',
  shared: 'tree.sharedEmpty',
  sharing: 'tree.sharedByMeEmpty',
  favourites: 'favourites.empty',
  boards: 'boards.empty',
};

export const idOf = (path: string) => path.split('/').pop() ?? '';
export const above = (path: string) => path.replace(/\/?[^/]*$/, '');

/** Folders, documents, files and links; the collections of notes, links and boards are places
 * of their own. */
export const kept = (node: ListedNode) =>
  !node.notes && !node.links && !node.boards && !node.unplaced;

export const editable = (nodes: ListedNode[]) =>
  nodes.length > 0 && nodes.every((node) => covers(node.role, 'edit') && !node.company);

/** A file as it is saved, a PDF with its notes, an image with its edits. */
export function savedOf(node: TreeNode): SavedFile | undefined {
  if (node.kind !== 'file') return undefined;
  const bytes =
    kindOf(node) === 'file' ? 'noted' : EDITABLE.has(node.media_type ?? '') ? 'edited' : 'file';
  return {
    name: savedName(node),
    type: node.media_type ?? 'application/octet-stream',
    href: `/api/nodes/${node.id}/${bytes}?download=1`,
  };
}

export function entryOf(node: ListedNode, heading?: string): FileEntry {
  return {
    name: node.id,
    label: node.title,
    fileName:
      node.kind === 'file' && node.extension ? `${node.title}.${node.extension}` : undefined,
    extension: node.extension,
    kind: node.kind === 'folder' ? 'folder' : 'file',
    shown: kindOf(node),
    size: node.size,
    modified: node.updated_at,
    by: node.updated_by?.name ?? null,
    heading,
    kept: node.kept,
  };
}

export type Dialog =
  | { type: 'document'; parent: string | null; title?: string }
  | { type: 'link'; parent: string | null }
  | { type: 'scan'; parent: string | null }
  | { type: 'copy'; node: TreeNode }
  | { type: 'editLink'; node: TreeNode }
  | { type: 'group'; node: TreeNode }
  | { type: 'rename'; node: Pick<TreeNode, 'id' | 'title'> }
  | { type: 'join'; nodes: ListedNode[] }
  | { type: 'gather'; nodes: ListedNode[]; name: string | null };

/** What a place's menus open, held apart from the menus, which close as they open it. */
export function dialogs() {
  let shown: Dialog | null = null;
  const told = new Set<() => void>();
  return {
    open: (dialog: Dialog | null) => {
      shown = dialog;
      told.forEach((tell) => tell());
    },
    get: () => shown,
    subscribe: (tell: () => void) => {
      told.add(tell);
      return () => told.delete(tell);
    },
  };
}

export type Dialogs = ReturnType<typeof dialogs>;

export interface Held {
  root: Root;
  nodes: Map<string, ListedNode>;
  folders: Map<string, { node: TreeNode | null; role: Role; confined: boolean }>;
  desk: Dialogs;
  /** The group of boards each heading of the boards' list stands for. */
  groups: Map<string, Pick<TreeNode, 'id' | 'title'>>;
}

export const nodesOf = (held: Held, paths: string[]) =>
  paths.map((path) => held.nodes.get(idOf(path))).filter((node) => node !== undefined);

export function folderKept(held: Held, path: string) {
  const folder = held.folders.get(path);
  return Boolean(folder?.confined && !covers(folder.role, 'edit'));
}

/** What the lists of a place have shown, one for every source made of it: the listings stay in
 * the query cache when the tree makes its sources anew, and opening an entry needs its node. */
export const HELD = new Map<Root, Held>();

export function heldOf(root: Root): Held {
  let held = HELD.get(root);
  if (!held) {
    held = { root, nodes: new Map(), folders: new Map(), desk: dialogs(), groups: new Map() };
    HELD.set(root, held);
  }
  return held;
}
