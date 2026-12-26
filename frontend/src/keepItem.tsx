import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HardDriveDownload, HardDriveUpload } from 'lucide-react';
import { useI18n } from './i18n';
import { mark, marks } from './kept';
import { MenuItem } from './menu';
import { keepNow, useKeeping } from './offline';
import type { ListedNode } from './tree';

const MARKS_KEY = ['offline', 'marks'];

/** Keeps the documents on this device whatever was opened lately, or lets them go. */
export function KeepItem({
  nodes,
  confined,
}: {
  nodes: Pick<ListedNode, 'id' | 'kind'>[];
  confined: boolean;
}) {
  const { t } = useI18n();
  const on = useKeeping();
  const queryClient = useQueryClient();
  const documents = nodes.filter((node) => node.kind === 'document').map((node) => node.id);
  const marked = useQuery({
    queryKey: MARKS_KEY,
    queryFn: async () => new Set(await marks()),
    enabled: on,
  });
  const change = useMutation({
    mutationFn: (kept: boolean) => mark(documents, kept),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: MARKS_KEY });
      void keepNow();
    },
  });
  if (!on || documents.length === 0 || documents.length !== nodes.length) return null;
  const all = marked.data !== undefined && documents.every((id) => marked.data.has(id));
  return (
    <MenuItem
      icon={all ? HardDriveUpload : HardDriveDownload}
      label={t(all ? 'offline.unmark' : 'offline.mark')}
      disabled={confined || !marked.isSuccess || change.isPending}
      hint={confined ? t('confined.hint') : undefined}
      onSelect={() => change.mutate(!all)}
    />
  );
}
