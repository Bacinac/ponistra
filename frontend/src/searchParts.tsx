import { createPortal } from 'react-dom';
import {
  CalendarDays,
  History,
  ListTodo,
  Lock,
  MessagesSquare,
  Mail,
  Paperclip,
  CircleHelp,
  User,
  Vault,
} from 'lucide-react';
import {
  Fragment,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useLocation } from 'react-router';
import { isMessageKey, useI18n } from './i18n';
import type { MessageKey } from './i18n/hr';
import { shortcutLabel } from './keys';
import { usePalette, type Choice } from './palette';
import { usePlaces } from './places';
import { searchHref, useTranslator } from './sentence';
import { useSettled } from './settled';
import { useVault, useVaultData } from './vault/state';
import { errorMessage, placeText, useOpen, type TreeNode } from './tree';
import { NodeIcon, PlaceLink } from './treeParts';
import { type Account, accountColor, correspondents } from './mailData';
import { useReachable } from './live';
import { Button, FilterChip, LinkButton, Status, TextLink } from './controls';
import { SectionLabel } from './headed';
import { SearchField } from './searchField';
import {
  allotted,
  asksVault,
  conversationHref,
  eventHref,
  EVERYWHERE,
  focusSearch,
  holdSearchBox,
  mailHref,
  marked,
  personHref,
  placeOf,
  replaced,
  resultHref,
  SHORTEST,
  taskHref,
  useMailAccounts,
  useSearch,
  useVaultHits,
  vaultHref,
  versionHref,
  type Period,
  type SearchFilter,
  type MailResult,
  type EventResult,
  type TaskResult,
  type PersonResult,
  type VaultResult,
  type VersionResult,
  type HelpResult,
  type ConversationResult,
  type Found,
  type SearchResult,
} from './search';

const GROUPS = [
  'documents',
  'mail',
  'conversations',
  'events',
  'tasks',
  'people',
  'vault',
  'versions',
  'help',
] as const;
type Group = (typeof GROUPS)[number];
interface Section {
  group: Group;
  items: { key: string; href: string; shown: ReactNode }[];
}

const SHOWN = 8;
const COMMANDS_SHOWN = 5;

type Groups = Omit<Found, 'filters'> & { vault: VaultResult[] };

/** A line saying the vault was not searched, where the user has one and it is locked. */
export function VaultLocked({ shown }: { shown: boolean }) {
  const { t } = useI18n();
  const { unlocked } = useVault();
  const vault = useVaultData();
  if (!shown || unlocked || !vault.data) return null;
  return (
    <p className="flex items-center gap-2 py-1.5 text-sm">
      <Status state="warning" icon={Lock} label={t('search.vaultLocked')} />
      <TextLink to="/vault">{t('vault.unlock')}</TextLink>
    </p>
  );
}

function Snippet({ text }: { text: string }) {
  return marked(text).map((part, index) =>
    part.mark ? (
      <mark key={index} className="rounded-sm bg-mark text-ink">
        {part.text}
      </mark>
    ) : (
      <Fragment key={index}>{part.text}</Fragment>
    ),
  );
}

export function ResultSummary({ result }: { result: SearchResult }) {
  const { t, formatNumber } = useI18n();
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="flex min-w-0 items-center gap-2">
        <NodeIcon node={result} decorative />
        <span className="truncate font-medium">
          {result.source === 'title' ? <Snippet text={result.snippet} /> : result.title}
        </span>
      </span>
      <span className="truncate pl-[26px] text-xs text-muted">{placeText(result, t)}</span>
      {result.source !== 'title' && (
        <span className="line-clamp-2 pl-[26px] text-sm text-muted">
          <span className="text-ink">{placeOf(result, t, formatNumber)}: </span>
          <Snippet text={result.snippet} />
        </span>
      )}
    </span>
  );
}

export function MailSummary({ result, accounts }: { result: MailResult; accounts: Account[] }) {
  const { t, formatDate, formatNumber } = useI18n();
  const came = result.accounts.flatMap((id) => accounts.filter((account) => account.id === id));
  const { attachment } = result;
  return (
    <span className="flex min-w-0 flex-1 gap-2">
      {came.length > 0 && (
        <span aria-hidden className="flex w-1 shrink-0 flex-col overflow-hidden rounded-full">
          {came.map((account) => (
            <span key={account.id} className={`flex-1 ${accountColor(account, result.seen)}`} />
          ))}
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-2">
          <Mail size={16} aria-hidden className="shrink-0 text-muted" />
          <span className="truncate font-medium">
            {result.marked ? <Snippet text={result.marked} /> : t('mail.noSubject')}
          </span>
        </span>
        <span className="truncate pl-6 text-xs text-muted">
          {result.box && `${result.box.name} · `}
          {correspondents(result, result.role)} · {formatDate(result.date)}
        </span>
        {result.snippet && (
          <span className="line-clamp-2 pl-6 text-sm text-muted">
            {attachment && (
              <span className="text-ink">
                <Paperclip size={12} aria-hidden className="mr-1 inline" />
                {t('search.attachment')} „{attachment.name}”
                {attachment.page && ` · ${t('search.page')} ${formatNumber(attachment.page)}`}:{' '}
              </span>
            )}
            <Snippet text={result.snippet} />
          </span>
        )}
      </span>
    </span>
  );
}

export function EventSummary({ result }: { result: EventResult }) {
  const { formatDay, formatTime } = useI18n();
  const start = new Date(result.all_day ? `${result.start}T00:00` : result.start);
  const when = result.all_day ? formatDay(start) : `${formatDay(start)} ${formatTime(start)}`;
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="flex min-w-0 items-center gap-2">
        <CalendarDays size={16} aria-hidden className="shrink-0 text-muted" />
        <span className="truncate font-medium">
          <Snippet text={result.marked} />
        </span>
      </span>
      <span className="truncate pl-6 text-xs text-muted">
        {when} · {result.calendar.name}
      </span>
      {result.snippet && (
        <span className="line-clamp-2 pl-6 text-sm text-muted">
          <Snippet text={result.snippet} />
        </span>
      )}
    </span>
  );
}

export function ConversationSummary({ result }: { result: ConversationResult }) {
  const { formatDay } = useI18n();
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="flex min-w-0 items-center gap-2">
        <MessagesSquare size={16} aria-hidden className="shrink-0 text-muted" />
        <span className="truncate font-medium">{result.title}</span>
      </span>
      <span className="truncate pl-6 text-xs text-muted">
        {result.by}, {formatDay(new Date(result.at))}: <Snippet text={result.snippet} />
      </span>
    </span>
  );
}

export function TaskSummary({ result }: { result: TaskResult }) {
  const { t, formatDay } = useI18n();
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="flex min-w-0 items-center gap-2">
        <ListTodo size={16} aria-hidden className="shrink-0 text-muted" />
        <span className={`truncate font-medium ${result.done ? 'text-muted line-through' : ''}`}>
          <Snippet text={result.marked} />
        </span>
      </span>
      {(result.done || result.due) && (
        <span className="truncate pl-6 text-xs text-muted">
          {result.done
            ? t('tasks.done')
            : `${t('tasks.due')}: ${formatDay(new Date(`${result.due}T00:00`))}`}
        </span>
      )}
    </span>
  );
}

export function PersonSummary({ result }: { result: PersonResult }) {
  const { t } = useI18n();
  const about = [result.title, result.organisation, result.email || result.phone]
    .filter(Boolean)
    .join(' · ');
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="flex min-w-0 items-center gap-2">
        <User size={16} aria-hidden className="shrink-0 text-muted" />
        <span className="truncate font-medium">{result.name}</span>
        <span className="ml-auto shrink-0 text-xs text-muted">
          {t(`search.person.${result.kind}`)}
        </span>
      </span>
      {about && <span className="truncate pl-6 text-xs text-muted">{about}</span>}
    </span>
  );
}

export function HelpSummary({ result }: { result: HelpResult }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="flex min-w-0 items-center gap-2">
        <CircleHelp size={16} aria-hidden className="shrink-0 text-muted" />
        <span className="truncate font-medium">{result.title}</span>
      </span>
      <span className="line-clamp-2 pl-6 text-sm text-muted">{result.summary}</span>
    </span>
  );
}

export function VersionSummary({ result }: { result: VersionResult }) {
  const { t, formatDate, formatNumber } = useI18n();
  const name =
    result.title ||
    (result.restored_from === null
      ? t('version.automatic')
      : `${t('version.restoredFrom')} ${formatNumber(result.restored_from)}`);
  const about = [
    result.document.title,
    `${t('version.number')} ${formatNumber(result.number)}`,
    formatDate(result.created_at),
  ].join(' · ');
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="flex min-w-0 items-center gap-2">
        <History size={16} aria-hidden className="shrink-0 text-muted" />
        <span className="truncate font-medium">
          {result.tab || !result.snippet ? name : <Snippet text={result.snippet} />}
        </span>
      </span>
      <span className="truncate pl-6 text-xs text-muted">{about}</span>
      {result.tab && (
        <span className="line-clamp-2 pl-6 text-sm text-muted">
          {result.tab.title && <span className="text-ink">{result.tab.title}: </span>}
          <Snippet text={result.snippet} />
        </span>
      )}
    </span>
  );
}

export function VaultSummary({ result }: { result: VaultResult }) {
  const about = [result.username, result.host, result.collectionName].filter(Boolean).join(' · ');
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="flex min-w-0 items-center gap-2">
        <Vault size={16} aria-hidden className="shrink-0 text-muted" />
        <span className="truncate font-medium">
          <Snippet text={result.marked} />
        </span>
      </span>
      {about && <span className="truncate pl-6 text-xs text-muted">{about}</span>}
    </span>
  );
}

function periodText(
  period: Period,
  t: (key: MessageKey) => string,
  formatDays: (first: string, last: string) => string,
): string {
  if (period.last) return t(`search.last.${period.last}`);
  if (period.from && period.to) return formatDays(period.from, period.to);
  if (period.from) return `${t('search.filter.since')} ${formatDays(period.from, period.from)}`;
  return `${t('search.filter.until')} ${formatDays(period.to ?? '', period.to ?? '')}`;
}

function filterText(
  filter: SearchFilter,
  t: (key: MessageKey) => string,
  formatDays: (first: string, last: string) => string,
): string {
  const { value } = filter;
  if (filter.error || value === undefined) return filter.token;
  if (typeof value !== 'string') return periodText(value, t, formatDays);
  if (filter.key === 'has') return t('search.filter.has');
  if (filter.role) return t(`mail.role.${filter.role}`);
  const kind = `search.kind.${value}`;
  return filter.key === 'kind' && isMessageKey(kind) ? t(kind) : value;
}

/** The filters the box holds, each to be taken out; a period of documents turns between when
 * they were made and when they were changed. */
export function FilterChips({
  text,
  filters,
  onChange,
}: {
  text: string;
  filters: SearchFilter[];
  onChange: (text: string) => void;
}) {
  const { t, formatDays } = useI18n();
  if (filters.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1">
      {filters.map((filter) => {
        const label = filter.key === 'kind' ? t('search.kind') : t(`search.filter.${filter.key}`);
        const dated = !filter.error && (filter.key === 'date' || filter.key === 'changed');
        return (
          <FilterChip
            key={`${filter.start}:${filter.token}`}
            name={!filter.error && filter.key !== 'has' ? label : undefined}
            onName={
              dated
                ? () => {
                    const key =
                      filter.key === 'date' ? 'search.token.changed' : 'search.token.date';
                    onChange(replaced(text, filter, `${t(key)}:${filter.raw}`));
                  }
                : undefined
            }
            turn={
              dated
                ? t(filter.key === 'date' ? 'search.filter.toChanged' : 'search.filter.toMade')
                : undefined
            }
            wrong={!!filter.error}
            removeLabel={`${t('search.filter.remove')} ${filter.token}`}
            onRemove={() => onChange(replaced(text, filter, ''))}
          >
            {filterText(filter, t, formatDays)}
          </FilterChip>
        );
      })}
    </ul>
  );
}

export function FilterErrors({ filters }: { filters: SearchFilter[] }) {
  const { t } = useI18n();
  return filters.map(
    (filter) =>
      filter.error && (
        <p key={`${filter.start}:${filter.token}`} className="text-sm text-danger">
          „{filter.token}”: {t(`search.error.${filter.error}`)}
        </p>
      ),
  );
}

/** Alt+/ reaches the box from anywhere; Ctrl+K only where nothing else took it, since in the text
 * it makes a link. */
function wantsSearch(event: globalThis.KeyboardEvent): boolean {
  if (event.defaultPrevented) return false;
  if (event.altKey && !event.ctrlKey && !event.metaKey) {
    return event.key === '/' || event.code === 'Slash';
  }
  return (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k';
}

export type PageFilter = [string, (value: string) => void];
export function SearchBox({
  here,
  filter,
  results,
}: {
  here?: Pick<TreeNode, 'id' | 'title'>;
  filter?: PageFilter;
  results?: HTMLElement | null;
}) {
  const { t } = useI18n();
  const reachable = useReachable();
  const opened = useOpen();
  const input = useRef<HTMLInputElement>(null);
  const list = useId();
  const [ownText, setOwnText] = useState('');
  // What was typed before the page set its filter stays in the box, and goes on in the filter
  // with the next change, instead of being lost mid-sentence.
  const kept = filter && !filter[0] && ownText ? ownText : null;
  const [q, setQ]: [string, (value: string) => void] = filter
    ? [
        kept ?? filter[0],
        (value) => {
          if (kept !== null) setOwnText('');
          filter[1](value);
        },
      ]
    : [ownText, setOwnText];
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const { pathname } = useLocation();
  const typed = useSettled(q.trim(), 150);
  const search = useSearch(open ? typed : '', EVERYWHERE, SHOWN);
  const found = typed.length >= SHORTEST ? search.data : undefined;
  const filters = found?.filters ?? [];
  const all: Groups = {
    documents: found?.documents ?? [],
    mail: found?.mail ?? [],
    conversations: found?.conversations ?? [],
    events: found?.events ?? [],
    tasks: found?.tasks ?? [],
    people: found?.people ?? [],
    vault: useVaultHits(found, typed),
    versions: found?.versions ?? [],
    help: found?.help ?? [],
  };
  const shares = allotted(
    GROUPS.map((group) => all[group].length),
    SHOWN,
  );
  const documents = all.documents.slice(0, shares[0]);
  const mail = all.mail.slice(0, shares[1]);
  const talks = all.conversations.slice(0, shares[2]);
  const events = all.events.slice(0, shares[3]);
  const tasks = all.tasks.slice(0, shares[4]);
  const people = all.people.slice(0, shares[5]);
  const vault = all.vault.slice(0, shares[6]);
  const versions = all.versions.slice(0, shares[7]);
  const help = all.help.slice(0, shares[8]);
  const accountsOf = useMailAccounts(mail);
  const palette = usePalette();
  const places = usePlaces();
  const text = q.trim();
  const commands =
    text.length >= SHORTEST
      ? [...(palette?.(text) ?? []), ...places(text)].slice(0, COMMANDS_SHOWN)
      : [];
  const listed: Section[] = [
    {
      group: 'documents',
      items: documents.map((result) => ({
        key: result.id,
        href: resultHref(result),
        shown: <ResultSummary result={result} />,
      })),
    },
    {
      group: 'mail',
      items: mail.map((result) => ({
        key: String(result.id),
        href: mailHref(result, accountsOf(result)),
        shown: <MailSummary result={result} accounts={accountsOf(result)} />,
      })),
    },
    {
      group: 'conversations',
      items: talks.map((result) => ({
        key: String(result.id),
        href: conversationHref(result),
        shown: <ConversationSummary result={result} />,
      })),
    },
    {
      group: 'events',
      items: events.map((result) => ({
        key: String(result.id),
        href: eventHref(result),
        shown: <EventSummary result={result} />,
      })),
    },
    {
      group: 'tasks',
      items: tasks.map((result) => ({
        key: String(result.id),
        href: taskHref(result),
        shown: <TaskSummary result={result} />,
      })),
    },
    {
      group: 'people',
      items: people.map((result) => ({
        key: `${result.kind}-${result.id}`,
        href: personHref(result),
        shown: <PersonSummary result={result} />,
      })),
    },
    {
      group: 'vault',
      items: vault.map((result) => ({
        key: result.id,
        href: vaultHref(result),
        shown: <VaultSummary result={result} />,
      })),
    },
    {
      group: 'versions',
      items: versions.map((result) => ({
        key: result.id,
        href: versionHref(result),
        shown: <VersionSummary result={result} />,
      })),
    },
    {
      group: 'help',
      items: help.map((result) => ({
        key: result.id,
        href: `/help/${result.id}`,
        shown: <HelpSummary result={result} />,
      })),
    },
  ];
  const sections = listed.filter((section) => section.items.length > 0);
  const hrefs = sections.flatMap((section) => section.items.map((item) => item.href));
  const options = commands.length + hrefs.length;
  const translator = useTranslator(go);

  // Empty on each page unless typed in: a page comes in a transition a moment after its link is
  // followed, and what is typed meanwhile stays.
  useEffect(() => {
    if (document.activeElement === input.current) return;
    setOwnText('');
    setOpen(false);
    setActive(-1);
  }, [pathname]);

  useEffect(() => {
    const letGo = holdSearchBox(input.current);
    function focus(event: globalThis.KeyboardEvent) {
      if (!wantsSearch(event)) return;
      event.preventDefault();
      focusSearch();
    }
    window.addEventListener('keydown', focus);
    return () => {
      window.removeEventListener('keydown', focus);
      letGo();
    };
  }, []);

  function placeResults(content: ReactNode) {
    return filter && results ? createPortal(content, results) : content;
  }

  function close() {
    setOpen(false);
    setActive(-1);
    input.current?.blur();
  }

  function go(to: string) {
    close();
    opened(to);
  }

  function showAll(within?: string) {
    const text = q.trim();
    if (!text) return;
    const params = new URLSearchParams({ q: text });
    if (within) params.set('in', within);
    go(`/search?${params}`);
  }

  function submit() {
    if (translator.pending) return;
    const href = hrefs[active - commands.length];
    if (commands[active]) perform(commands[active]);
    else if (href) go(href);
    else if (!translator.translate(q)) showAll();
  }

  function perform(choice: Choice) {
    if (choice.disabled) return;
    setQ('');
    close();
    choice.run();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = active + (event.key === 'ArrowDown' ? 1 : -1);
      setActive(next >= options ? -1 : next < -1 ? options - 1 : next);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    } else if (event.key === 'Escape') {
      if (filter) setQ('');
      close();
    }
  }

  return (
    <div className="relative w-10 shrink-0 @max-[46rem]/toolbar:focus-within:absolute @max-[46rem]/toolbar:focus-within:inset-x-2 @max-[46rem]/toolbar:focus-within:top-2 @max-[46rem]/toolbar:focus-within:z-40 @max-[46rem]/toolbar:focus-within:w-auto @min-[46rem]/toolbar:w-72 @min-[46rem]/toolbar:shrink">
      <SearchField
        toolbar
        ref={input}
        role="combobox"
        aria-expanded={open}
        aria-controls={list}
        aria-activedescendant={active >= 0 ? `${list}-${active}` : undefined}
        label={t('search.label')}
        placeholder={t(reachable ? 'search.placeholder' : 'offline.needed')}
        disabled={!reachable}
        value={q}
        onChange={(value) => {
          setQ(value);
          setActive(-1);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        className="w-full"
      />
      {!q && (
        <kbd className="pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 rounded border border-line px-1 font-sans text-xs text-muted @min-[46rem]/toolbar:block">
          {shortcutLabel('Alt-/')}
        </kbd>
      )}
      {open &&
        (!filter || text) &&
        placeResults(
          <div
            onMouseDown={(event) => event.preventDefault()}
            className={
              filter
                ? 'flex max-h-[30dvh] flex-col overflow-y-auto border-t border-line bg-raised p-1 text-ink'
                : 'absolute top-full right-0 z-50 mt-1 flex max-h-[70dvh] w-[min(30rem,calc(100vw-1rem))] flex-col overflow-y-auto rounded border border-line bg-raised p-1 text-ink shadow-lg @max-[46rem]/toolbar:left-0 @max-[46rem]/toolbar:w-auto'
            }
          >
            {filters.length > 0 && (
              <div className="px-1 pt-1 pb-1.5">
                <FilterChips text={text} filters={filters} onChange={setQ} />
              </div>
            )}
            {options > 0 && (
              <div id={list} role="listbox" aria-label={t('search.label')}>
                {commands.map((choice, index) => (
                  <div
                    key={choice.id}
                    id={`${list}-${index}`}
                    role="option"
                    aria-selected={index === active}
                    aria-disabled={choice.disabled}
                    onClick={() => perform(choice)}
                    className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-hover aria-disabled:cursor-default aria-disabled:opacity-40 aria-selected:bg-selected"
                  >
                    <choice.icon size={16} aria-hidden className="text-muted" />
                    <span className="grow">{choice.label}</span>
                    {choice.keys && (
                      <kbd className="font-sans text-xs text-muted">
                        {shortcutLabel(choice.keys)}
                      </kbd>
                    )}
                  </div>
                ))}
                {sections.map((section, at) => {
                  const before =
                    commands.length +
                    sections.slice(0, at).reduce((sum, each) => sum + each.items.length, 0);
                  return (
                    <div
                      key={section.group}
                      role="group"
                      aria-labelledby={`${list}-${section.group}`}
                    >
                      {sections.length > 1 && (
                        <div className="px-2 pt-2 pb-1">
                          <SectionLabel id={`${list}-${section.group}`}>
                            {t(`search.${section.group}`)}
                          </SectionLabel>
                        </div>
                      )}
                      {section.items.map((item, index) => (
                        <PlaceLink
                          key={item.key}
                          id={`${list}-${before + index}`}
                          role="option"
                          aria-selected={before + index === active}
                          to={item.href}
                          onClick={close}
                          className="flex rounded px-2 py-1.5 hover:bg-hover aria-selected:bg-selected"
                        >
                          {item.shown}
                        </PlaceLink>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}
            <div className="px-2">
              <FilterErrors filters={filters} />
              <VaultLocked shown={found !== undefined && asksVault(filters)} />
              {translator.pending && (
                <p className="py-1.5 text-sm text-muted">{t('search.ai.translating')}</p>
              )}
              {translator.failed && (
                <p className="py-1.5 text-sm text-danger">
                  {errorMessage(translator.failed, t)}{' '}
                  <LinkButton inText onClick={() => go(searchHref(translator.sentence ?? text))}>
                    {t('search.ai.literal')}
                  </LinkButton>
                </p>
              )}
            </div>
            {typed.length < SHORTEST ? (
              commands.length === 0 && (
                <p className="px-2 py-1.5 text-sm text-muted">{t('search.hint')}</p>
              )
            ) : search.isError ? (
              <p className="px-2 py-1.5 text-sm text-danger">{errorMessage(search.error, t)}</p>
            ) : (
              options === 0 &&
              !search.isFetching && (
                <p className="px-2 py-1.5 text-sm text-muted">
                  {t('search.none')} „{typed}”.
                </p>
              )
            )}
            {typed.length >= SHORTEST && (
              <div className="mt-1 flex flex-wrap gap-1 border-t border-line pt-1 text-sm">
                <Button tone="quiet" onClick={() => showAll()}>
                  {t('search.all')}
                </Button>
                {here && (
                  <Button tone="quiet" onClick={() => showAll(here.id)} className="min-w-0">
                    <span className="truncate">
                      {t('search.in')} „{here.title}”
                    </span>
                  </Button>
                )}
              </div>
            )}
          </div>,
        )}
      {translator.dialog}
    </div>
  );
}
