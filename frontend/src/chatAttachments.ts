import type { StoredFile } from './api';
import { useState, type DragEvent } from 'react';
import { upload } from './api';
import { dropped } from './drag';
import { useHeldRelease } from './release';
import { type ListedNode, type TreeNode } from './tree';
import { isHidden } from './upload';

interface Attaching {
  key: number;
  name: string;
  size: number;
  sent: number;
  stored?: StoredFile;
  node?: TreeNode;
  failure?: Error;
}

let keys = 0;

let handed: { conversation: string; text: string; files: File[] } | null = null;

/** A file a message carries: bytes that belong to the conversation (`href`), or a file of the
 * tree (`node`), which is absent for someone without a right to it. */
export interface Carried {
  id: number | string;
  name: string;
  blob: string | null;
  size: number | null;
  media_type: string | null;
  href: string | null;
  picture: boolean;
  node: ListedNode | null;
}

/** The files of a message being written: each uploads the moment it is added. */
export function useAttachments() {
  const [items, setItems] = useState<Attaching[]>([]);
  const change = (key: number, part: Partial<Attaching>) =>
    setItems((all) => all.map((each) => (each.key === key ? { ...each, ...part } : each)));
  const addFiles = (files: File[]) => {
    const made = files.map((file) => ({
      file,
      item: { key: ++keys, name: file.name, size: file.size, sent: 0 },
    }));
    setItems((all) => [...all, ...made.map((each) => each.item)]);
    for (const { file, item } of made)
      upload(file, (sent) => change(item.key, { sent })).then(
        (stored) => change(item.key, { stored }),
        (failure: Error) => change(item.key, { failure }),
      );
  };
  useHeldRelease(items.some((each) => !each.stored && !each.node && !each.failure));
  return {
    items,
    addFiles,
    addNode: (node: TreeNode) =>
      setItems((all) => [...all, { key: ++keys, name: node.title, size: 0, sent: 0, node }]),
    remove: (key: number) => setItems((all) => all.filter((each) => each.key !== key)),
    clear: () => setItems([]),
    ready: items.every((each) => each.stored || each.node),
    given: () =>
      items.map((each) =>
        each.node ? { node: each.node.id } : { blob: each.stored!.sha256, name: each.name },
      ),
  };
}

export type Attachments = ReturnType<typeof useAttachments>;

/** Lets files dragged from the computer fall anywhere on a conversation's column. */
export function dropTarget(attachments: Attachments) {
  const carriesFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files');
  return {
    onDragOver: (event: DragEvent) => {
      if (carriesFiles(event)) event.preventDefault();
    },
    onDrop: (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      void dropped(event.dataTransfer).then((picked) =>
        attachments.addFiles(picked.filter((each) => !isHidden(each)).map((each) => each.file)),
      );
    },
  };
}

/** Leaves what another app shared for the composer of the conversation about to open. */
export function handOver(conversation: string, text: string, files: File[]) {
  handed = { conversation, text, files };
}

export function peekHanded(conversation: string): { text: string; files: File[] } | null {
  return handed?.conversation === conversation ? handed : null;
}

export function takeHanded(conversation: string): { text: string; files: File[] } | null {
  if (handed?.conversation !== conversation) return null;
  const found = handed;
  handed = null;
  return found;
}
