import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  Archive,
  CalendarDays,
  History,
  ListTodo,
  MessagesSquare,
  Mail,
  MailOpen,
  Star,
  StarOff,
  Trash2,
  User,
  Vault,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { compact } from './address';
import { getJson, postJson } from './api';
import type { RowAction } from './choice';
import { ConfirmDialog } from './dialogs';
import {
  useFavouriteMarks,
  KIND_ICONS,
  nodeHref,
  TREE,
  useToTrash,
  type FoundNode,
  type NodeKind,
} from './tree';
import { dayOf, ZONE } from './calendarData';
import type { NoteKind } from './editor/schema';
import { useI18n } from './i18n';
import type { MessageKey } from './i18n/hr';
import { cellQuery, tabHref } from './tabs';
import { fold, matches, useHeld, wordsOf } from './vault/search';
import { hostOf } from './vault/secret';
import { type Account, ACCOUNTS, type Accounts, inBox, type Person, type Role } from './mailData';
import { useReachable } from './live';

export const KINDS = [
  'document',
  'file',
  'link',
  'folder',
  'mail',
  'conversation',
  'event',
  'task',
  'person',
  'vault',
  'version',
] as const;
export type SearchKind = (typeof KINDS)[number];
export const SEARCH_ICONS: Record<SearchKind, LucideIcon> = {
  ...KIND_ICONS,
  mail: Mail,
  conversation: MessagesSquare,
  event: CalendarDays,
  task: ListTodo,
  person: User,
  vault: Vault,
  version: History,
};
export const LAST = ['week', 'month', 'year'] as const;

export const SHORTEST = 2;
const MARK = '\ue000';
const END = '\ue001';

/** Where a search looks, besides what its words and filters ask: inside one folder of
 * documents, or among one kind of result alone. */
export interface SearchScope {
  in?: string | null;
  kind?: NodeKind;
}

export const EVERYWHERE: SearchScope = {};

interface Address {
  section?: string;
  /** The number the section's heading shows, where a style numbers it. */
  heading?: string;
  paragraph?: number;
  /** The number the block shows, where a style numbers it. */
  number?: string;
  table?: number;
  cell?: string;
  /** The name of the cell's table, where it has one. */
  name?: string;
  image?: number;
  chart?: number;
  pdf?: number;
  note?: NoteKind;
}

export interface Period {
  from?: string | null;
  to?: string | null;
  last?: (typeof LAST)[number];
}

/** A filter typed among the words, as the backend read it: where it stands in the box, what it
 * narrows to, or why it cannot. */
export interface SearchFilter {
  key: 'kind' | 'from' | 'account' | 'folder' | 'date' | 'changed' | 'has';
  token: string;
  /** Its value as typed. */
  raw: string;
  start: number;
  end: number;
  value?: string | Period;
  role?: Role;
  error?: 'empty' | 'invalid_kind' | 'invalid_date' | 'invalid_has';
}

export interface MailResult {
  id: number;
  folder: number;
  account: number | null;
  accounts: number[];
  subject: string;
  sender: Partial<Person>;
  to: Person[];
  date: string;
  seen: boolean;
  /** The role of the folder it is in. */
  role: Role | '';
  /** The shared mailbox it is in, none in the user's own. */
  box: { id: number; name: string } | null;
  attachment: { id: number; name: string; page: number | null } | null;
  hits: number;
  snippet: string;
  /** The subject with the words that matched marked. */
  marked: string;
}

export interface EventResult {
  id: number;
  master: number | null;
  calendar: { id: number; name: string; color: number; account: string | null };
  summary: string;
  /** The summary with the words that matched marked. */
  marked: string;
  /** The place or the description where the words matched there. */
  snippet: string;
  location: string;
  all_day: boolean;
  /** The day of an all-day event, else the start on the user's clock. */
  start: string;
  end: string;
  recurring: boolean;
  /** The occurrences of a series that matched; a series is one hit. */
  hits: number;
}

export interface TaskResult {
  id: number;
  text: string;
  marked: string;
  due: string | null;
  done: boolean;
}

type PersonKind = 'contact' | 'colleague' | 'directory';

export interface PersonResult {
  kind: PersonKind;
  id: number;
  name: string;
  organisation: string;
  title: string;
  email: string;
  phone: string;
}

/** An item of the vault matched in the browser: the server never sees what it holds. */
export interface VaultResult {
  id: string;
  collection: string;
  collectionName: string;
  name: string;
  marked: string;
  username: string;
  host: string;
}

/** A document's newest version that says the words, asked for by vrsta:verzija. */
export interface VersionResult {
  id: string;
  number: number;
  title: string;
  created_at: string;
  restored_from: number | null;
  editors: { id: number; name: string }[];
  document: FoundNode;
  /** The tab whose text matched; none where the version's title did. */
  tab: { id: string; title: string } | null;
  /** The versions of the document that matched; the document is one hit. */
  hits: number;
  snippet: string;
}

export interface HelpResult {
  id: string;
  title: string;
  summary: string;
}

export interface ConversationResult {
  id: number;
  conversation: string;
  /** The message whose thread this one answers. */
  parent: number | null;
  kind: 'meeting' | 'direct' | 'group' | 'channel';
  title: string;
  by: string;
  at: string;
  snippet: string;
}

export function conversationHref({ conversation, id, parent }: ConversationResult): string {
  return `/chat/${conversation}?message=${parent ?? id}${parent ? `&reply=${id}` : ''}`;
}

export interface Found {
  filters: SearchFilter[];
  documents: SearchResult[];
  mail: MailResult[];
  conversations: ConversationResult[];
  events: EventResult[];
  tasks: TaskResult[];
  people: PersonResult[];
  versions: VersionResult[];
  help: HelpResult[];
}

export interface SearchResult extends FoundNode {
  source: 'title' | 'link' | 'tab' | 'block' | 'comment' | 'page' | 'data';
  tab: { id: string; title: string } | null;
  page: number | null;
  block: string | null;
  address: Address | null;
  thread: string | null;
  hits: number;
  snippet: string;
}

export function searchQuery(q: string, scope: SearchScope, limit: number): string {
  const params = new URLSearchParams({
    q: scope.kind ? `${q} kind:${scope.kind}` : q,
    limit: String(limit),
    zone: ZONE,
  });
  if (scope.in) params.set('in', scope.in);
  return params.toString();
}

export function useSearch(q: string, scope: SearchScope, limit: number) {
  const { language } = useI18n();
  const text = q.trim();
  return useQuery({
    queryKey: [...TREE, 'search', text, scope, limit, language],
    queryFn: () =>
      getJson<Found>(`/api/search?${searchQuery(text, scope, limit)}&lang=${language}`),
    enabled: text.length >= SHORTEST,
    placeholderData: keepPreviousData,
  });
}

/** The box's text with the filter's token put in place of the one typed, or taken out. */
export function replaced(text: string, filter: SearchFilter, token: string): string {
  const at =
    text.slice(filter.start, filter.end) === filter.token
      ? filter.start
      : text.indexOf(filter.token);
  if (at < 0) return text;
  return `${text.slice(0, at)}${token}${text.slice(at + filter.token.length)}`
    .replace(/\s+/g, ' ')
    .trim();
}

/** The box's text with the token in place of the filter of the same keys, or after the words. */
export function withFilter(
  text: string,
  filters: SearchFilter[],
  keys: SearchFilter['key'][],
  token: string,
): string {
  const same = filters.find((filter) => keys.includes(filter.key));
  return same ? replaced(text, same, token) : `${text.trim()} ${token}`.trim();
}

export function marked(snippet: string): { text: string; mark: boolean }[] {
  return snippet
    .split(END)
    .flatMap((chunk) => {
      const [before, inside] = chunk.split(MARK);
      return [
        { text: before, mark: false },
        ...(inside === undefined ? [] : [{ text: inside, mark: true }]),
      ];
    })
    .filter((part) => part.text);
}

export function resultHref(result: SearchResult): string {
  if (result.source === 'tab' && result.tab) return tabHref(nodeHref(result), result.tab);
  if (result.source === 'block' && result.tab && result.block) {
    const { cell, table, name } = result.address ?? {};
    const query = cell
      ? cellQuery(cell, { id: result.block, name: name ?? null, first: table === 1 })
      : new URLSearchParams({ block: result.block }).toString();
    return `${tabHref(nodeHref(result), result.tab)}?${query}`;
  }
  if (result.source === 'comment' && result.thread) {
    const thread = new URLSearchParams({
      panel: 'comments',
      comment: result.thread,
    });
    const home = nodeHref(result);
    return `${result.tab ? tabHref(home, result.tab) : home}?${thread}`;
  }
  if (result.source === 'page' && result.page) {
    const page = new URLSearchParams({ page: String(result.page) });
    const word = marked(result.snippet).find((part) => part.mark)?.text;
    if (word) page.set('find', word);
    return `${nodeHref(result)}?${page}`;
  }
  return nodeHref(result);
}

export function eventHref(result: EventResult): string {
  const day = result.all_day ? result.start : dayOf(new Date(result.start));
  return `/calendar/day/${day}?event=${result.id}`;
}

export function taskHref(result: TaskResult): string {
  return `/tasks?task=${result.id}`;
}

export function personHref(result: PersonResult): string {
  if (result.kind === 'contact') return `/contacts/${result.id}`;
  return `/contacts?${new URLSearchParams({ q: result.email || result.name })}`;
}

export function vaultHref(result: VaultResult): string {
  return `/vault/${result.collection}/${result.id}`;
}

export function versionHref(result: VersionResult): string {
  const version = `${nodeHref(result.document)}/versions/${compact(result.id)}`;
  return result.tab ? `${version}/${compact(result.tab.id)}` : version;
}

/** Whether the filters leave the vault in: none, or its kind alone. */
export function asksVault(filters: SearchFilter[]): boolean {
  return filters.every((filter) => filter.key === 'kind' && filter.value === 'vault');
}

/** The words typed besides the filters and the operators, folded. */
export function plainWords(text: string, filters: SearchFilter[]): string[] {
  let kept = '';
  let at = 0;
  for (const filter of filters) {
    kept += text.slice(at, filter.start);
    at = filter.end;
  }
  kept += text.slice(at);
  return wordsOf(
    kept
      .split(/\s+/)
      .filter((word) => !word.startsWith('-') && word.toLowerCase() !== 'or')
      .join(' '),
  );
}

/** The text with each word one of the words starts marked, as the server marks a snippet. */
export function markWords(text: string, words: string[]): string {
  return text.replace(/[\p{L}\p{N}]+/gu, (word) =>
    words.some((each) => fold(word).startsWith(each)) ? `${MARK}${word}${END}` : word,
  );
}

/** The vault's items the words match, while it is unlocked and the filters leave it in. */
export function useVaultHits(found: Found | undefined, text: string): VaultResult[] {
  const { t } = useI18n();
  const wanted = found !== undefined && asksVault(found.filters);
  const held = useHeld(wanted);
  const words = wanted ? plainWords(text, found.filters) : [];
  if (words.length === 0 || !held.data) return [];
  return held.data
    .filter(({ item }) => matches(item, words))
    .map(({ item, collection }) => ({
      id: item.id,
      collection: collection.id,
      collectionName: collection.kind === 'personal' ? t('vault.mine') : collection.name,
      name: item.secret.name,
      marked: markWords(item.secret.name, words),
      username: item.secret.username,
      host: item.secret.urls.map(hostOf).find(Boolean) ?? '',
    }));
}

/** How many of each group a short list shows: an equal share each, and what a group too short
 * for its share leaves goes to the longer ones. */
export function allotted(counts: number[], most: number): number[] {
  const shown = counts.map(() => 0);
  let left = most;
  let open = counts.flatMap((count, index) => (count > 0 ? [index] : []));
  while (left > 0 && open.length > 0) {
    const share = Math.floor(left / open.length);
    if (share === 0) {
      for (const index of open.slice(0, left)) shown[index] += 1;
      break;
    }
    for (const index of open) {
      const more = Math.min(share, counts[index] - shown[index]);
      shown[index] += more;
      left -= more;
    }
    open = open.filter((index) => shown[index] < counts[index]);
  }
  return shown;
}

/** A number with words of its own, as "Članak 3.", names its place by itself. */
function named(number: string, word: string): string {
  return /\s/.test(number) ? number : `${word} ${number}`;
}

/** Where in its node a hit is, as a reader would point to it, by the numbers its document shows. */
export function placeOf(
  result: SearchResult,
  t: (key: MessageKey) => string,
  formatNumber: (value: number) => string,
): string {
  if (result.source === 'tab') return t('search.tab');
  if (result.source === 'link') return t('kind.link');
  if (result.source === 'data') return t('search.data');
  if (result.source === 'comment') {
    return [result.tab?.title, t('search.comment')].filter(Boolean).join(' · ');
  }
  if (result.source === 'page') return `${t('search.page')} ${formatNumber(result.page ?? 0)}`;
  const { section, heading, table, cell, image, chart, pdf, paragraph, number, note } =
    result.address ?? {};
  return [
    result.tab?.title,
    section && named(heading ?? section, t('search.section')),
    table && `${t('search.table')} ${formatNumber(table)}`,
    cell && `${t('search.cell')} ${cell}`,
    image && `${t('search.image')} ${formatNumber(image)}`,
    chart && `${t('search.chart')} ${formatNumber(chart)}`,
    pdf && `${t('search.pdf')} ${formatNumber(pdf)}`,
    pdf && result.page && `${t('search.page')} ${formatNumber(result.page)}`,
    paragraph &&
      (number
        ? named(number, t('search.paragraph'))
        : `${t('search.paragraph')} ${formatNumber(paragraph)}`),
    note && t(note === 'end' ? 'search.endnote' : 'search.footnote'),
  ]
    .filter(Boolean)
    .join(' · ');
}

export function mailHref(
  result: Pick<MailResult, 'id' | 'folder' | 'account'> & Partial<Pick<MailResult, 'box'>>,
  accounts: Account[],
): string {
  const first = accounts.find((account) => account.id === result.account);
  const path = `/mail/${result.folder}/${result.id}${first && !first.together ? `?account=${first.id}` : ''}`;
  return inBox(path, result.box?.id ?? null);
}

/** The accounts of the mailbox each message is in, the user's own or a shared one's. */
export function useMailAccounts(mail: MailResult[]): (result: MailResult) => Account[] {
  const boxes = [...new Set(mail.map((result) => result.box?.id ?? null))];
  const found = useQueries({
    queries: boxes.map((box) => ({
      queryKey: [...ACCOUNTS, box],
      queryFn: () => getJson<Accounts>(inBox('/api/mail/accounts', box)),
    })),
  });
  return (result) => found[boxes.indexOf(result.box?.id ?? null)]?.data?.accounts ?? [];
}

let box: HTMLInputElement | null = null;

export function focusSearch(): void {
  box?.focus();
  box?.select();
}

/** Makes the box the one `focusSearch` reaches; what it returns lets go of it. */
export function holdSearchBox(own: HTMLInputElement | null): () => void {
  box = own;
  return () => {
    if (box === own) box = null;
  };
}

/** Asks the search again once what it found has changed. */
export function useSearchRefresh() {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: [...TREE, 'search'] });
}

/** Adding to the favourites and moving to the trash the documents found, as their folder does. */
export function useNodeActions() {
  const { t } = useI18n();
  const marks = useFavouriteMarks();
  const trash = useToTrash();
  const actionsOf = (on: { id: string }[], done: () => void): RowAction[] => {
    const ids = on.map((node) => node.id);
    const kept = ids.every((id) => marks.ids.has(id));
    return [
      {
        icon: kept ? StarOff : Star,
        label: t(kept ? 'favourites.remove' : 'favourites.add'),
        disabled: marks.change.isPending,
        onSelect: () => marks.change.mutate({ nodes: ids, favourite: !kept }, { onSuccess: done }),
      },
      {
        icon: Trash2,
        label: t('tree.toTrash'),
        disabled: trash.isPending,
        onSelect: () => trash.mutate(ids, { onSuccess: done }),
      },
    ];
  };
  return {
    actionsOf,
    remove: (on: { id: string }[], done: () => void) =>
      trash.mutate(
        on.map((node) => node.id),
        { onSuccess: done },
      ),
    failure: marks.change.error ?? trash.error,
  };
}

/** A message found or listed outside its folder: the folder and mailbox it is in. */
export interface FoundMail {
  id: number;
  folder: number;
  box?: { id: number } | null;
  role?: Role | '';
  seen?: boolean;
  flagged?: boolean;
}

type MailAction = 'seen' | 'unseen' | 'flagged' | 'unflagged' | 'move';

/** Marking, archiving and deleting messages from wherever they are listed, each folder asked for
    its own. */
export function useMailActions() {
  const { t } = useI18n();
  const client = useQueryClient();
  const reachable = useReachable();
  const change = useMutation({
    mutationFn: ({ on, action, to }: { on: FoundMail[]; action: MailAction; to?: Role }) => {
      const folders = new Map<string, FoundMail[]>();
      for (const each of on) {
        const key = `${each.box?.id ?? ''}:${each.folder}`;
        folders.set(key, [...(folders.get(key) ?? []), each]);
      }
      return Promise.all(
        [...folders.values()].map((messages) =>
          postJson(
            inBox(`/api/mail/folders/${messages[0].folder}/chosen`, messages[0].box?.id ?? null),
            { action, to, where: { messages: messages.map((each) => each.id) } },
          ),
        ),
      );
    },
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['mail'] }),
        client.invalidateQueries({ queryKey: [...TREE, 'search'] }),
      ]),
  });
  const halted = change.isPending || !reachable;
  const actionsOf = (on: FoundMail[], done: () => void): RowAction[] => {
    const act = (action: MailAction, to?: Role, only = on) =>
      change.mutate({ on: only, action, to }, { onSuccess: done });
    const notTrashed = on.filter((each) => each.role !== 'trash');
    return [
      {
        icon: MailOpen,
        label: t('mail.markSeen'),
        disabled: halted || on.every((each) => each.seen === true),
        onSelect: () => act('seen'),
      },
      {
        icon: Mail,
        label: t('mail.markUnseen'),
        disabled: halted || on.every((each) => each.seen === false),
        onSelect: () => act('unseen'),
      },
      {
        icon: Star,
        label: t('favourites.add'),
        disabled: halted || on.every((each) => each.flagged === true),
        onSelect: () => act('flagged'),
      },
      {
        icon: StarOff,
        label: t('favourites.remove'),
        disabled: halted || on.every((each) => each.flagged === false),
        onSelect: () => act('unflagged'),
      },
      {
        icon: Archive,
        label: t('mail.archive'),
        disabled: halted || on.every((each) => each.role === 'archive'),
        onSelect: () => act('move', 'archive'),
      },
      {
        icon: Trash2,
        label: t('mail.delete'),
        disabled: halted || notTrashed.length === 0,
        onSelect: () => act('move', 'trash', notTrashed),
      },
    ];
  };
  return {
    actionsOf,
    remove: (on: FoundMail[], done: () => void) => {
      const notTrashed = on.filter((each) => each.role !== 'trash');
      if (!halted && notTrashed.length)
        change.mutate({ on: notTrashed, action: 'move', to: 'trash' }, { onSuccess: done });
    },
    failure: change.error,
  };
}

/** Writing to, starring and deleting the people found, as the contacts do; only a contact of
    one's own is starred or deleted. */
export function usePeopleActions() {
  const { t, formatNumber } = useI18n();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [removing, setRemoving] = useState<{ on: PersonResult[]; done: () => void } | null>(null);
  const settled = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ['contacts'] }),
      client.invalidateQueries({ queryKey: [...TREE, 'search'] }),
    ]);
  const star = useMutation({
    mutationFn: ({ on, starred }: { on: PersonResult[]; starred: boolean }) =>
      postJson('/api/contacts/star', { contacts: on.map((each) => each.id), starred }),
    onSettled: settled,
  });
  const remove = useMutation({
    mutationFn: (on: PersonResult[]) =>
      postJson('/api/contacts/delete', { contacts: on.map((each) => each.id) }),
    onSettled: settled,
  });
  const writeTo = (on: PersonResult[]) =>
    `/mail?${new URLSearchParams(
      on
        .filter((each) => each.email)
        .flatMap((each) => [
          ['to', each.email],
          ['name', each.name],
        ]),
    )}`;
  const own = (on: PersonResult[]) => on.every((each) => each.kind === 'contact');
  const actionsOf = (on: PersonResult[], done: () => void): RowAction[] => [
    {
      icon: Mail,
      label: t('contacts.write'),
      disabled: !on.some((each) => each.email),
      onSelect: () => void navigate(writeTo(on)),
    },
    {
      icon: Star,
      label: t('contacts.star'),
      disabled: star.isPending || !own(on),
      onSelect: () => star.mutate({ on, starred: true }, { onSuccess: done }),
    },
    {
      icon: StarOff,
      label: t('contacts.unstar'),
      disabled: star.isPending || !own(on),
      onSelect: () => star.mutate({ on, starred: false }, { onSuccess: done }),
    },
    {
      icon: Trash2,
      label: t('contacts.deleteMany'),
      disabled: remove.isPending || !own(on),
      onSelect: () => setRemoving({ on, done }),
    },
  ];
  const dialog = removing && (
    <ConfirmDialog
      heading={t('contacts.deleteManyTitle')}
      confirmLabel={t('contacts.deleteMany')}
      onConfirm={() =>
        remove.mutate(removing.on, {
          onSuccess: () => {
            setRemoving(null);
            removing.done();
          },
        })
      }
      onClose={() => setRemoving(null)}
    >
      {`${t('explorer.selected')}: ${formatNumber(removing.on.length)}. ${t('contacts.deleteChosen')}`}
    </ConfirmDialog>
  );
  return {
    actionsOf,
    remove: (on: PersonResult[], done: () => void) => {
      if (own(on)) setRemoving({ on, done });
    },
    failure: star.error ?? remove.error,
    dialog,
  };
}
