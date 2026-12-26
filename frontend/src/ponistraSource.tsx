import { type DragEvent } from 'react';
import { useSearchParams } from 'react-router';
import { AccessPanel, Audience } from './access';
import { getJson, patchJson, postJson, upload } from './api';
import { MoveDialog } from './dialogs';
import { startDrag } from './drag';
import type { FileSource, Listed } from './files';
import type { MessageKey } from './i18n/hr';
import { PreviewPanel } from './preview';
import {
  boardGroups,
  covers,
  nodeHref,
  placeText,
  type FoundNode,
  type ListedNode,
  type Placement,
  type Role,
  type TreeNode,
} from './tree';
import { NodeIcon } from './treeParts';
import { placed, useUploads } from './upload';

import {
  above,
  editable,
  EMPTY,
  entryOf,
  folderKept,
  heldOf,
  idOf,
  kept,
  nodesOf,
  ROOT_LISTS,
  rootKey,
  savedOf,
  type Held,
  type Root,
} from './ponistraFilesData';
import {
  Create,
  GroupItems,
  HeadingItems,
  Host,
  Join,
  Marks,
  More,
  Places,
  SharedToggle,
  ShareFolder,
} from './ponistraFiles';

/** The folder's own sharing, and that of an entry its menu asked for. */
function useAccess(held: Held, path: string) {
  const [params, setParams] = useSearchParams();
  if (params.get('panel') !== 'access') return null;
  const id = params.get('node') ?? idOf(path);
  const node = held.nodes.get(id) ?? held.folders.get(path)?.node;
  if (!node || node.id !== id) return null;
  return <AccessPanel key={node.id} node={node} onClose={() => setParams({})} />;
}

/** A place of Ponistra's own tree as a source of the file browser: paths are chains of node ids
 * from the place's top, the entries' labels their titles. Documents open in their editors, files
 * on their pages; what Ponistra does beyond files comes through the source's menus and panels. */
export function ponistraSource(
  root: Root,
  name: string,
  t: (key: MessageKey) => string,
): FileSource {
  const held = heldOf(root);
  const remember = (children: ListedNode[]) =>
    children.forEach((node) => held.nodes.set(node.id, node));
  const headings = (children: (ListedNode & FoundNode)[]) => {
    if (root === 'favourites')
      return new Map(children.map((node) => [node.id, placeText(node, t)]));
    if (root === 'boards')
      return new Map(
        boardGroups(children, t).flatMap(({ title, group, boards }) => {
          if (group) held.groups.set(title, group);
          return boards.map((board) => [board.id, title] as const);
        }),
      );
    return new Map<string, string>();
  };
  return {
    key: rootKey(root),
    name,
    writable: root === 'mine',
    trash: true,
    list: async (path): Promise<Listed> => {
      if (!path) {
        const listing = await getJson<{
          children: (ListedNode & FoundNode)[];
          role?: Role;
          confined?: boolean;
        }>(ROOT_LISTS[root]);
        remember(listing.children);
        held.folders.set('', {
          node: null,
          role: listing.role ?? 'read',
          confined: Boolean(listing.confined),
        });
        const under = headings(listing.children);
        const shown = listing.children.filter(kept);
        return {
          path,
          entries: (root === 'boards'
            ? boardGroups(shown, t).flatMap((group) => group.boards)
            : shown
          ).map((node) => entryOf(node, under.get(node.id))),
          writable: root === 'mine',
        };
      }
      const listing = await getJson<{
        folder: TreeNode;
        children: ListedNode[];
        role: Role;
        confined: boolean;
      }>(`/api/nodes?parent=${idOf(path)}`);
      remember(listing.children);
      held.folders.set(path, {
        node: listing.folder,
        role: listing.role,
        confined: listing.confined,
      });
      return {
        path,
        entries: listing.children.filter(kept).map((node) => entryOf(node)),
        writable: covers(listing.role, 'edit'),
        kept: listing.confined && !covers(listing.role, 'edit'),
      };
    },
    labels: async (path) => {
      const parts = path.split('/').filter(Boolean);
      if (!parts.length) return [];
      const placement = await getJson<Placement>(`/api/nodes/${parts.at(-1)}`);
      const titles = new Map(placement.path.map((node) => [node.id, node.title]));
      return parts.map((id) => titles.get(id) ?? held.nodes.get(id)?.title ?? id);
    },
    rawHref: (path, download) => `/api/nodes/${idOf(path)}/file${download ? '?download=1' : ''}`,
    pictureHref: (path) => {
      const picture = held.nodes.get(idOf(path))?.picture;
      return picture ? `/api/nodes/${idOf(path)}/picture?v=${picture}` : '';
    },
    zipHref: (paths) =>
      `/api/nodes/zip?${new URLSearchParams(paths.map((path) => ['node', idOf(path)])).toString()}`,
    openHref: (path, entry) => {
      const node = held.nodes.get(idOf(path));
      if (node) return nodeHref(node);
      return nodeHref({
        id: idOf(path),
        kind: entry.kind === 'folder' ? 'folder' : 'document',
        title: entry.label ?? entry.name,
      });
    },
    saved: (path) => {
      const node = held.nodes.get(idOf(path));
      return node && savedOf(node);
    },
    read: () => Promise.reject(new Error('not_text')),
    write: () => Promise.reject(new Error('not_text')),
    folder: (path, title) =>
      postJson('/api/nodes', { kind: 'folder', title, parent: idOf(path) || null }),
    rename: async (path, to) => {
      if (above(path) !== above(to))
        return postJson('/api/nodes/move', {
          nodes: [idOf(path)],
          parent: idOf(above(to)) || null,
        });
      return patchJson(`/api/nodes/${idOf(path)}`, { title: idOf(to) });
    },
    remove: (paths) => postJson('/api/nodes/trash', { nodes: paths.map(idOf) }),
    put: async (path, _name, file) =>
      placed(await upload(file), file.name, idOf(path) || null, file.lastModified),
    icon: (path) => {
      const node = held.nodes.get(idOf(path));
      return node ? <NodeIcon node={node} /> : undefined;
    },
    marks: (path) => <Marks held={held} path={path} />,
    columns: [
      {
        label: 'explorer.updatedBy',
        className: 'hidden text-sm text-muted @4xl:table-cell',
        cell: (_, entry) => entry.by,
      },
      {
        label: 'access.title',
        className: 'hidden text-sm text-muted @xl:table-cell',
        cell: (path) => {
          const node = held.nodes.get(idOf(path));
          return node && <Audience node={node} />;
        },
      },
    ],
    create: (path) => <Create held={held} path={path} />,
    moveTo: (paths, onClose) => <MoveDialog nodes={nodesOf(held, paths)} onClose={onClose} />,
    more: (paths, done) => <More held={held} paths={paths} done={done} />,
    chosenActions: (paths) => <Join held={held} paths={paths} />,
    headingItems: (heading) => <HeadingItems held={held} heading={heading} />,
    changes: (paths) => editable(nodesOf(held, paths)),
    useSend: function useSend() {
      const uploads = useUploads();
      return (path, picked) => uploads.start(picked, idOf(path) || null);
    },
    actions: (path) => (path ? <ShareFolder held={held} path={path} /> : null),
    folderItems: (path) =>
      root === 'boards' && path ? <GroupItems held={held} path={path} /> : null,
    usePanel(path) {
      return useAccess(held, path);
    },
    preview: (path, chosen, onClose) => (
      <PreviewPanel
        chosen={nodesOf(held, chosen)}
        kept={folderKept(held, path) || nodesOf(held, chosen).some((node) => node.kept)}
        onClose={onClose}
      />
    ),
    showing: () => root === 'boards',
    makes: () => root !== 'boards',
    empty: (path) => (path && root !== 'boards' ? 'tree.empty' : EMPTY[root]),
    aside: (path) =>
      root === 'shared' || root === 'sharing' ? (
        path ? null : (
          <SharedToggle root={root} />
        )
      ) : root === 'mine' && !path ? (
        <Places />
      ) : null,
    dragged: (event: DragEvent, paths, saved) => startDrag(event, paths.map(idOf), saved),
    host: <Host held={held} />,
  };
}
