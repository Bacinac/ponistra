import { upload } from './api';
import { runJob } from './jobs';
import { useTreeChange, type ImportReport as Report, type Tab, type TreeNode } from './tree';
import { named } from './upload';

export function sourceHref(node: TreeNode): string {
  return `/api/nodes/${node.id}/source?download=1`;
}

export function isComplete(report: Report): boolean {
  return (
    Object.keys(report.lost).length === 0 &&
    report.fonts.length === 0 &&
    !report.accepted &&
    !report.functions?.length
  );
}

export interface ImportedInto {
  tab: Tab;
  report: Report;
}

/** A file's tabs put after the document's own. */
export function useImportInto(documentId: string) {
  return useTreeChange(async (file: File) => {
    const stored = await upload(file);
    return runJob<ImportedInto>(
      'into',
      { document: documentId, blob: stored.sha256, title: named(file.name).title },
      file.name,
    );
  });
}

/** The document read from its file once more, as the import reads it now. */
export function useReimport() {
  return useTreeChange((node: TreeNode) =>
    runJob<TreeNode>('reimport', { document: node.id }, node.title),
  );
}

/** Whether the import of a document left anything behind to tell its editors. */
export function leftBehind(node: TreeNode): boolean {
  return Boolean(node.imported) && !isComplete(node.imported!);
}
