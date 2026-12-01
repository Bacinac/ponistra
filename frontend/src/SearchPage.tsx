import { CalendarDays, Paperclip, Plus, Search, Shapes, Trash2, X } from 'lucide-react';
import { useEventsDeleted } from './calendar';
import { ChoiceList, useChoice, type ChoiceRow, type RowAction } from './choice';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Frame, Loading } from './frame';
import { useI18n } from './i18n';
import { Menu, MenuItem, MenuSub } from './menu';
import {
  eventHref,
  EventSummary,
  FilterChips,
  FilterErrors,
  KINDS,
  LAST,
  mailHref,
  MailSummary,
  useMailAccounts,
  conversationHref,
  ConversationSummary,
  personHref,
  PersonSummary,
  resultHref,
  ResultSummary,
  SEARCH_ICONS,
  SHORTEST,
  taskHref,
  TaskSummary,
  useSearch,
  useVaultHits,
  vaultHref,
  VaultLocked,
  VaultSummary,
  HelpSummary,
  versionHref,
  VersionSummary,
  asksVault,
  withFilter,
  useMailActions,
  useNodeActions,
  usePeopleActions,
  useSearchRefresh,
  type EventResult,
  type SearchFilter,
} from './search';
import { useTaskActions } from './tasks';
import { useTranslator } from './sentence';
import { button, field, iconButton, primaryButton } from './styles';
import { errorMessage, PlaceLink, useNode } from './tree';

const MOST = 50;

function AddFilter({
  text,
  filters,
  onChange,
}: {
  text: string;
  filters: SearchFilter[];
  onChange: (text: string) => void;
}) {
  const { t } = useI18n();
  const add = (keys: SearchFilter['key'][], token: string) =>
    onChange(withFilter(text, filters, keys, token));
  return (
    <Menu
      align="start"
      trigger={
        <button type="button" className={`${button} py-1`}>
          <Plus size={14} aria-hidden />
          {t('search.filter.add')}
        </button>
      }
    >
      <MenuSub icon={Shapes} label={t('search.kind')}>
        {KINDS.map((kind) => (
          <MenuItem
            key={kind}
            icon={SEARCH_ICONS[kind]}
            label={t(`search.kind.${kind}`)}
            onSelect={() => add(['kind'], `${t('search.token.kind')}:${t(`search.value.${kind}`)}`)}
          />
        ))}
      </MenuSub>
      <MenuSub icon={CalendarDays} label={t('search.filter.date')}>
        {LAST.map((last) => (
          <MenuItem
            key={last}
            icon={CalendarDays}
            label={t(`search.last.${last}`)}
            onSelect={() =>
              add(['date', 'changed'], `${t('search.token.date')}:${t(`search.value.${last}`)}`)
            }
          />
        ))}
      </MenuSub>
      <MenuItem
        icon={Paperclip}
        label={t('search.filter.has')}
        onSelect={() => add(['has'], t('search.token.has'))}
      />
    </Menu>
  );
}

/** A kind of result, chosen from as the list it comes from and offering the same actions. */
function Group<T, Id extends string | number>({
  heading,
  items,
  idOf,
  actions,
  onRemove,
  failure,
  children,
}: {
  heading: string;
  items: T[];
  idOf: (item: T) => Id;
  actions?: (on: T[], done: () => void) => RowAction[];
  onRemove?: (on: T[], done: () => void) => void;
  failure?: Error | null;
  children: (item: T, row: ChoiceRow) => ReactNode;
}) {
  const { t } = useI18n();
  const choice = useChoice(items.map(idOf));
  const refresh = useSearchRefresh();
  const done = () => {
    choice.choose([]);
    refresh();
  };
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium tracking-wide text-muted uppercase">{heading}</h2>
      {failure && <p className="text-sm text-danger">{errorMessage(failure, t)}</p>}
      <ChoiceList<T, Id>
        items={items}
        idOf={idOf}
        choice={choice}
        label={heading}
        className="divide-y divide-line rounded border border-line"
        choosable={actions ? undefined : () => false}
        actions={actions && ((on) => actions(on, done))}
        onRemove={onRemove && ((on) => onRemove(on, done))}
      >
        {children}
      </ChoiceList>
      {items.length === MOST && <p className="text-sm text-muted">{t('search.limited')}</p>}
    </section>
  );
}

export function SearchPage() {
  const { t, formatDate, formatNumber } = useI18n();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const q = params.get('q') ?? '';
  const within = params.get('in');
  const search = useSearch(q, { in: within }, MOST);
  const folder = useNode(within);
  const [draft, setDraft] = useState(q);
  const translator = useTranslator((to) => {
    setDraft(new URL(to, window.location.origin).searchParams.get('q') ?? '');
    void navigate(to);
  });
  const [shown, setShown] = useState(q);
  if (q !== shown) {
    setShown(q);
    setDraft(q);
  }

  function update(next: Record<string, string | null>) {
    const merged = new URLSearchParams(params);
    for (const [key, value] of Object.entries(next)) {
      if (value) merged.set(key, value);
      else merged.delete(key);
    }
    setParams(merged, { replace: true });
  }

  const ask = (text: string) => update({ q: text.trim() || null });
  const refine = (text: string) => update({ q: text.trim() || null });
  const text = q.trim();
  const found = text.length >= SHORTEST ? search.data : undefined;
  const filters = found?.filters ?? [];
  const documents = found?.documents ?? [];
  const mail = found?.mail ?? [];
  const talks = found?.conversations ?? [];
  const events = found?.events ?? [];
  const tasks = found?.tasks ?? [];
  const people = found?.people ?? [];
  const vault = useVaultHits(found, text);
  const versions = found?.versions ?? [];
  const help = found?.help ?? [];
  const accountsOf = useMailAccounts(mail);
  const row = 'flex min-w-0 flex-1 items-start gap-3 px-3 py-2';
  const plain = `${row} hover:bg-hover`;
  const nodeActions = useNodeActions();
  const mailActions = useMailActions();
  const taskActions = useTaskActions();
  const eventsDeleted = useEventsDeleted();
  const peopleActions = usePeopleActions();
  const deleteEvents = (on: EventResult[], done: () => void) =>
    eventsDeleted.ask(
      on.map((each) => ({
        event: each.master ?? each.id,
        summary: each.summary,
        series: each.recurring || each.master !== null,
      })),
      done,
    );

  return (
    <Frame title={t('search.title')} searchable={false}>
      <section className="flex w-full max-w-4xl flex-col gap-4">
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            if (!translator.pending && !translator.translate(draft)) ask(draft);
          }}
          className="flex gap-2"
        >
          <input
            type="search"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            aria-label={t('search.label')}
            placeholder={t('search.placeholder')}
            className={`${field} min-w-0 flex-1`}
          />
          <button type="submit" disabled={translator.pending} className={primaryButton}>
            <Search size={16} aria-hidden />
            <span className="sr-only sm:not-sr-only">{t('search.label')}</span>
          </button>
        </form>
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <FilterChips text={text} filters={filters} onChange={refine} />
            {within && (
              <span className="inline-flex min-w-0 items-center gap-1 rounded border border-line py-0.5 pr-0.5 pl-2">
                <span className="truncate">
                  {t('search.in')} „{folder.data?.node.title ?? '…'}”
                </span>
                <button
                  type="button"
                  aria-label={t('search.everywhere')}
                  title={t('search.everywhere')}
                  onClick={() => update({ in: null })}
                  className={iconButton}
                >
                  <X size={14} aria-hidden />
                </button>
              </span>
            )}
            <AddFilter text={text} filters={filters} onChange={refine} />
          </div>
          {translator.pending && <p className="text-sm text-muted">{t('search.ai.translating')}</p>}
          {translator.failed && (
            <p className="text-sm text-danger">
              {errorMessage(translator.failed, t)}{' '}
              <button
                type="button"
                onClick={() => ask(translator.sentence ?? draft)}
                className="underline underline-offset-2"
              >
                {t('search.ai.literal')}
              </button>
            </p>
          )}
          <FilterErrors filters={filters} />
          <VaultLocked shown={found !== undefined && asksVault(filters)} />
        </div>
        {text.length < SHORTEST ? (
          <p className="text-muted">{t('search.hint')}</p>
        ) : search.isPending ? (
          <Loading />
        ) : search.isError ? (
          <p className="text-danger">{errorMessage(search.error, t)}</p>
        ) : documents.length +
            mail.length +
            events.length +
            talks.length +
            tasks.length +
            people.length +
            vault.length +
            versions.length +
            help.length ===
          0 ? (
          <p className="text-muted">
            {t('search.none')} „{text}”.
          </p>
        ) : (
          <>
            {documents.length > 0 && (
              <Group
                heading={t('search.documents')}
                items={documents}
                idOf={(result) => result.id}
                actions={nodeActions.actionsOf}
                onRemove={nodeActions.remove}
                failure={nodeActions.failure}
              >
                {(result, { opener }) => (
                  <PlaceLink {...opener} to={resultHref(result)} className={row}>
                    <ResultSummary result={result} />
                    <span className="hidden shrink-0 flex-col items-end text-sm text-muted sm:flex">
                      {formatDate(result.updated_at)}
                      {result.hits > 1 && (
                        <span className="text-xs">
                          {t('search.hits')}: {formatNumber(result.hits)}
                        </span>
                      )}
                    </span>
                  </PlaceLink>
                )}
              </Group>
            )}
            {mail.length > 0 && (
              <Group
                heading={t('search.mail')}
                items={mail}
                idOf={(result) => result.id}
                actions={mailActions.actionsOf}
                onRemove={mailActions.remove}
                failure={mailActions.failure}
              >
                {(result, { opener }) => (
                  <Link {...opener} to={mailHref(result, accountsOf(result))} className={row}>
                    <MailSummary result={result} accounts={accountsOf(result)} />
                    {result.hits > 1 && (
                      <span className="hidden shrink-0 text-xs text-muted sm:block">
                        {t('search.hits')}: {formatNumber(result.hits)}
                      </span>
                    )}
                  </Link>
                )}
              </Group>
            )}
            {events.length > 0 && (
              <Group
                heading={t('search.events')}
                items={events}
                idOf={(result) => result.id}
                actions={(on, done) => [
                  {
                    icon: Trash2,
                    label: t('calendar.delete'),
                    disabled: eventsDeleted.pending,
                    onSelect: () => deleteEvents(on, done),
                  },
                ]}
                onRemove={deleteEvents}
                failure={eventsDeleted.error}
              >
                {(result, { opener }) => (
                  <Link {...opener} to={eventHref(result)} className={row}>
                    <EventSummary result={result} />
                    {result.hits > 1 && (
                      <span className="hidden shrink-0 text-xs text-muted sm:block">
                        {t('search.occurrences')}: {formatNumber(result.hits)}
                      </span>
                    )}
                  </Link>
                )}
              </Group>
            )}
            {talks.length > 0 && (
              <Group heading={t('search.conversations')} items={talks} idOf={(result) => result.id}>
                {(result) => (
                  <Link to={conversationHref(result)} className={plain}>
                    <ConversationSummary result={result} />
                  </Link>
                )}
              </Group>
            )}
            {tasks.length > 0 && (
              <Group
                heading={t('search.tasks')}
                items={tasks}
                idOf={(result) => result.id}
                actions={taskActions.actionsOf}
                onRemove={taskActions.remove}
                failure={taskActions.failure}
              >
                {(result, { opener }) => (
                  <Link {...opener} to={taskHref(result)} className={row}>
                    <TaskSummary result={result} />
                  </Link>
                )}
              </Group>
            )}
            {people.length > 0 && (
              <Group
                heading={t('search.people')}
                items={people}
                idOf={(result) => `${result.kind}-${result.id}`}
                actions={peopleActions.actionsOf}
                onRemove={peopleActions.remove}
                failure={peopleActions.failure}
              >
                {(result, { opener }) => (
                  <Link {...opener} to={personHref(result)} className={row}>
                    <PersonSummary result={result} />
                  </Link>
                )}
              </Group>
            )}
            {vault.length > 0 && (
              <Group heading={t('search.vault')} items={vault} idOf={(result) => result.id}>
                {(result) => (
                  <Link to={vaultHref(result)} className={plain}>
                    <VaultSummary result={result} />
                  </Link>
                )}
              </Group>
            )}
            {versions.length > 0 && (
              <Group heading={t('search.versions')} items={versions} idOf={(result) => result.id}>
                {(result) => (
                  <Link to={versionHref(result)} className={plain}>
                    <VersionSummary result={result} />
                    {result.hits > 1 && (
                      <span className="hidden shrink-0 text-xs text-muted sm:flex">
                        {t('search.versionHits')}: {formatNumber(result.hits)}
                      </span>
                    )}
                  </Link>
                )}
              </Group>
            )}
            {help.length > 0 && (
              <Group heading={t('search.help')} items={help} idOf={(result) => result.id}>
                {(result) => (
                  <Link to={`/help/${result.id}`} className={plain}>
                    <HelpSummary result={result} />
                  </Link>
                )}
              </Group>
            )}
          </>
        )}
      </section>
      {translator.dialog}
      {eventsDeleted.dialog}
      {peopleActions.dialog}
    </Frame>
  );
}
