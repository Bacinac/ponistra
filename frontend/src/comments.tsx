import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckIcon, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { deleteJson, patchJson, postJson } from './api';
import { useSession } from './auth';
import { ConfirmDialog } from './dialogs';
import { Loading, Panel } from './frame';
import { useI18n } from './i18n';
import { ActionsMenu, MenuItem, MenuSeparator } from './menu';
import { covers, errorMessage, type Role, type TreeNode } from './tree';
import { inCell, type InText } from './anchors';
import { Button, Check, IconButton, Quote, Status, TextArea } from './controls';
import { Draft, Thread, threadsKey, useDesk, useThreads, ThreadComment } from './commentsData';

/** What a thread is about as its card names it: the text it quotes, the page of its point or,
 * empty, its cell. */
function useAbout(): (about: Pick<Draft, 'anchor' | 'quote'>) => string {
  const { t, formatNumber } = useI18n();
  return ({ anchor, quote }) =>
    quote ||
    ('page' in anchor
      ? `${t('pdf.page')} ${formatNumber(anchor.page)}`
      : inCell(anchor)
        ? t('table.cell')
        : '');
}

function Composer({
  label,
  placeholder,
  initial = '',
  focused = false,
  pending,
  onSubmit,
  onCancel,
}: {
  label: string;
  placeholder: string;
  initial?: string;
  focused?: boolean;
  pending: boolean;
  onSubmit: (text: string) => void;
  onCancel?: () => void;
}) {
  const { t } = useI18n();
  const [text, setText] = useState(initial);
  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (text.trim() && !pending) onSubmit(text);
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <TextArea
        autoFocus={focused}
        value={text}
        rows={3}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) submit();
          else if (event.key === 'Escape' && onCancel) {
            event.preventDefault();
            onCancel();
          }
        }}
        className="resize-y text-sm"
      />
      <div className="flex justify-end gap-2">
        {onCancel && <Button onClick={onCancel}>{t('tree.cancel')}</Button>}
        <Button type="submit" disabled={!text.trim() || pending} tone="primary">
          {label}
        </Button>
      </div>
    </form>
  );
}

function ThreadCard({
  thread,
  active,
  shown,
  lost,
  writable,
  me,
  onShow,
  onLeave,
  onChange,
  pending,
}: {
  thread: Thread;
  active: boolean;
  shown: number;
  lost: boolean;
  writable: boolean;
  me: number | undefined;
  onShow: () => void;
  onLeave: () => void;
  onChange: (request: () => Promise<unknown>) => void;
  pending: boolean;
}) {
  const { t, formatDate } = useI18n();
  const about = useAbout()(thread);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ThreadComment | null>(null);
  const card = useRef<HTMLElement>(null);
  const resolved = thread.resolved_at !== null;
  const resolve = (resolved: boolean) =>
    onChange(() => patchJson(`/api/threads/${thread.id}`, { resolved }));

  useEffect(() => {
    if (active) card.current?.scrollIntoView({ block: 'nearest' });
  }, [active, shown]);

  const activate = (event: MouseEvent) => {
    if (!active && !(event.target as Element).closest('button, a, textarea, [role="menu"]'))
      onShow();
  };

  return (
    <article
      ref={card}
      aria-label={about}
      aria-current={active || undefined}
      onClick={activate}
      className={`flex flex-col gap-2 rounded-lg border p-2 ${active ? 'border-focus bg-raised' : 'border-line'}`}
    >
      <Quote onClick={onShow}>{about}</Quote>
      {lost && <Status state="warning" label={t('comment.lost')} />}
      <ol className="flex flex-col gap-2">
        {thread.comments.map((comment) => (
          <li key={comment.id} className="flex flex-col gap-0.5">
            <div className="flex items-center gap-1">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">
                  {comment.author?.name ?? (comment.outside_author || t('comment.formerUser'))}
                </p>
                <p className="text-xs text-muted">
                  {formatDate(comment.created_at)}
                  {comment.outside_author && ` · ${t('comment.imported')}`}
                  {comment.edited_at && ` · ${t('comment.edited')}`}
                </p>
              </div>
              {comment.author?.id === me && (
                <ActionsMenu>
                  <MenuItem
                    icon={Pencil}
                    label={t('comment.edit')}
                    onSelect={() => setEditing(comment.id)}
                  />
                  <MenuSeparator />
                  <MenuItem
                    icon={Trash2}
                    label={t('comment.delete')}
                    onSelect={() => setDeleting(comment)}
                  />
                </ActionsMenu>
              )}
            </div>
            {editing === comment.id ? (
              <Composer
                label={t('tree.save')}
                placeholder={t('comment.placeholder')}
                initial={comment.body}
                focused
                pending={pending}
                onSubmit={(body) => {
                  onChange(() => patchJson(`/api/comments/${comment.id}`, { body }));
                  setEditing(null);
                }}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <p className="text-sm break-words whitespace-pre-wrap">{comment.body}</p>
            )}
          </li>
        ))}
      </ol>
      {resolved ? (
        <div className="flex items-center gap-2">
          <Status state="ok" label={t('comment.resolved')} />
          <p className="min-w-0 flex-1 text-xs text-muted">
            {thread.resolved_by?.name ?? t('comment.formerUser')} ·{' '}
            {formatDate(thread.resolved_at!)}
          </p>
          <IconButton
            label={t('comment.reopen')}
            disabled={!writable}
            onClick={() => resolve(false)}
          >
            <RotateCcw size={14} aria-hidden />
          </IconButton>
        </div>
      ) : (
        <>
          {active && (
            <Composer
              key={thread.comments.length}
              label={t('comment.reply')}
              placeholder={t('comment.replyPlaceholder')}
              pending={pending}
              onSubmit={(body) =>
                onChange(() => postJson(`/api/threads/${thread.id}/comments`, { body }))
              }
            />
          )}
          <div className="flex justify-end">
            <IconButton
              label={t('comment.resolve')}
              disabled={!writable}
              onClick={() => {
                resolve(true);
                if (active) onLeave();
              }}
            >
              <CheckIcon size={14} aria-hidden />
            </IconButton>
          </div>
        </>
      )}
      {deleting && (
        <ConfirmDialog
          heading={t('comment.deleteTitle')}
          confirmLabel={t('comment.delete')}
          onConfirm={() => onChange(() => deleteJson(`/api/comments/${deleting.id}`))}
          onClose={() => setDeleting(null)}
        >
          {t('comment.deleteWarning')}
        </ConfirmDialog>
      )}
    </article>
  );
}

function inTextOrder(threads: Thread[], inText: InText | null): Thread[] {
  const at = (thread: Thread) => {
    const index = inText?.order.indexOf(thread.id) ?? -1;
    return index < 0 ? Infinity : index;
  };
  return threads.toSorted((a, b) => at(a) - at(b) || a.created_at.localeCompare(b.created_at));
}

export function CommentsPanel({
  document,
  tab,
  role,
  onClose,
}: {
  document: TreeNode;
  tab: string | null;
  role: Role;
  onClose: () => void;
}) {
  const { t, formatNumber } = useI18n();
  const about = useAbout();
  const queryClient = useQueryClient();
  const desk = useDesk()!;
  const me = useSession().data?.user?.id;
  const threads = useThreads(document.id);
  const [resolvedShown, setResolvedShown] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: threadsKey(document.id) });
  const change = useMutation({
    mutationFn: (request: () => Promise<unknown>) => request(),
    onSettled: refresh,
  });
  const create = useMutation({
    mutationFn: ({ draft, body }: { draft: Draft; body: string }) =>
      postJson<Thread>(`/api/nodes/${document.id}/threads`, { ...draft, body }),
    onSuccess: (thread) => {
      desk.drop();
      desk.show(thread.id);
    },
    onSettled: refresh,
  });
  const writable = covers(role, 'edit');
  const draft = desk.draft?.tab === tab ? desk.draft : null;
  const here = threads.data?.filter((thread) => thread.tab === tab) ?? [];
  const open = inTextOrder(
    here.filter((thread) => !thread.resolved_at),
    desk.inText,
  );
  const resolved = here
    .filter((thread) => thread.resolved_at)
    .toSorted((a, b) => b.resolved_at!.localeCompare(a.resolved_at!));
  const failure = change.error ?? create.error;
  const activeResolved = resolved.some((thread) => thread.id === desk.active);

  const [wasActiveResolved, setWasActiveResolved] = useState(activeResolved);
  if (activeResolved !== wasActiveResolved) {
    setWasActiveResolved(activeResolved);
    if (activeResolved) setResolvedShown(true);
  }

  const card = (thread: Thread) => (
    <ThreadCard
      key={thread.id}
      thread={thread}
      active={thread.id === desk.active}
      shown={desk.shown}
      lost={!thread.resolved_at && Boolean(desk.inText?.lost.includes(thread.id))}
      writable={writable}
      me={me}
      onShow={() => desk.show(thread.id)}
      onLeave={() => desk.show(null)}
      onChange={change.mutate}
      pending={change.isPending}
    />
  );

  return (
    <Panel title={t('comment.list')} onClose={onClose}>
      {draft && (
        <section
          aria-label={t('comment.new')}
          className="flex flex-col gap-2 rounded-lg border border-focus bg-raised p-2"
        >
          <Quote>{about(draft)}</Quote>
          <Composer
            key={JSON.stringify(draft.anchor)}
            label={t('command.comment')}
            placeholder={t('comment.placeholder')}
            focused
            pending={create.isPending}
            onSubmit={(body) => create.mutate({ draft, body })}
            onCancel={desk.drop}
          />
        </section>
      )}
      {failure && <p className="text-sm text-danger">{errorMessage(failure, t)}</p>}
      {threads.isPending ? (
        <Loading />
      ) : threads.isError ? (
        <p className="text-sm text-danger">{errorMessage(threads.error, t)}</p>
      ) : (
        <>
          {open.length === 0 && !draft && (
            <p className="text-sm text-muted">{t('comment.empty')}</p>
          )}
          {open.map(card)}
          {resolved.length > 0 && (
            <Check
              className="text-muted"
              checked={resolvedShown}
              onChange={(checked) => setResolvedShown(checked)}
              label={
                <>
                  {t('comment.showResolved')} ({formatNumber(resolved.length)})
                </>
              }
            />
          )}
          {resolvedShown && resolved.map(card)}
        </>
      )}
    </Panel>
  );
}
