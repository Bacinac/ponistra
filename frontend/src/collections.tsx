import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderOpen, Mail, Pencil, Plus, Send, Sheet } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ApiError, deleteJson, getJson, postJson, putJson } from './api';
import { Cancel, ConfirmDialog, Labelled, Modal } from './dialogs';
import { useAi } from './editor/runs';
import { Loading } from './frame';
import { Unfold } from './headed';
import { LANGUAGE_NAMES, LANGUAGES, useI18n, type Language } from './i18n';
import { accountName, useAccounts, type Person } from './mailData';
import { useMessageAction } from './mailTriage';
import { Recipients } from './recipients';
import { button, primaryButton } from './styles';
import { codeText, errorMessage, nodeHref } from './tree';
import { day } from './when';
import { same } from './same';
import {
  Button,
  Check,
  IconButton,
  IconLink,
  Input,
  Radio,
  Select,
  Status,
  TextArea,
  type State,
} from './controls';

interface Placed {
  id: string;
  title: string;
}

interface CollectionMonth {
  id: number;
  month: string;
  folder: Placed | null;
  table: Placed | null;
  past: boolean;
  asked_at: string | null;
  delivered_at: string | null;
  sent_at: string | null;
  failed: string;
  kept: number;
  waiting: number;
  passed: number;
  missed: number;
  due_at: string;
}

export interface Collection {
  id: number;
  name: string;
  accounts: number[];
  senders: string[];
  words: string[];
  attached: boolean;
  recognise: boolean;
  since: string;
  folder: Placed | null;
  recap: Placed | null;
  to: Person[];
  account: number | null;
  day: number;
  hour: number;
  sends: 'draft' | 'send';
  text: string;
  currency: string;
  language: Language;
  active: boolean;
  error: string;
  months: CollectionMonth[];
}

interface CollectionItem {
  id: number;
  state: 'waiting' | 'kept' | 'passed' | 'failed';
  error: string;
  subject: string;
  supplier: string;
  date: string | null;
  amount: string | null;
  currency: string;
  converted: string | null;
  rated: '' | 'reference' | 'hand';
  files: number;
  message: number | null;
  folder: number | null;
  node: Placed | null;
}

type Written = Omit<Collection, 'id' | 'folder' | 'recap' | 'error' | 'months'>;

const COLLECTIONS = ['mail', 'collections'];
const DAYS = Array.from({ length: 28 }, (_, at) => at + 1);
const HOURS = Array.from({ length: 24 }, (_, at) => at);

function useCollections() {
  return useQuery({
    queryKey: COLLECTIONS,
    queryFn: () => getJson<{ collections: Collection[] }>('/api/collections'),
  });
}

function listed(text: string): string[] {
  return text
    .split(/[,;\n]/)
    .map((each) => each.trim())
    .filter(Boolean);
}

function fresh(language: Language): Written {
  const today = new Date();
  return {
    name: '',
    accounts: [],
    senders: [],
    words: [],
    attached: true,
    recognise: false,
    since: day(new Date(today.getFullYear(), today.getMonth(), 1)),
    to: [],
    account: null,
    day: 1,
    hour: 9,
    sends: 'draft',
    text: '',
    currency: 'EUR',
    language,
    active: true,
  };
}

function consentAsked(error: Error | null): boolean {
  return error instanceof ApiError && error.code === 'consent_needed';
}

function CollectionForm({
  collection,
  onDone,
}: {
  collection: Collection | null;
  onDone: () => void;
}) {
  const { t, language } = useI18n();
  const queryClient = useQueryClient();
  const accounts = useAccounts().data?.accounts ?? [];
  const ai = useAi().data === true;
  const [given, setGiven] = useState<Written>(collection ?? fresh(language));
  const [senders, setSenders] = useState(given.senders.join(', '));
  const [words, setWords] = useState(given.words.join(', '));
  const [removing, setRemoving] = useState(false);
  const held = { given, senders, words };
  const [opened] = useState(held);
  const unchanged = collection !== null && same(held, opened);
  const change = (values: Partial<Written>) => setGiven((before) => ({ ...before, ...values }));
  const save = useMutation({
    mutationFn: (consent: boolean) => {
      const sent = {
        ...given,
        senders: listed(senders),
        words: listed(words),
        ...(consent && { consent: 'once' }),
      };
      return collection
        ? putJson<Collection>(`/api/collections/${collection.id}`, sent)
        : postJson<Collection>('/api/collections', sent);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: COLLECTIONS });
      onDone();
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteJson(`/api/collections/${collection?.id}`),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: COLLECTIONS });
      onDone();
    },
  });
  const failure = consentAsked(save.error) ? remove.error : (save.error ?? remove.error);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate(false);
  };
  const chosen = new Set(given.accounts);
  const ready =
    given.name.trim() !== '' &&
    given.since !== '' &&
    (given.sends === 'draft' || given.to.length > 0);
  return (
    <form onSubmit={submit} className="flex max-w-xl flex-col gap-3">
      <Labelled label={t('collections.name')}>
        {(id) => (
          <Input
            id={id}
            value={given.name}
            maxLength={150}
            required
            onChange={(event) => change({ name: event.target.value })}
          />
        )}
      </Labelled>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-semibold">{t('collections.takes')}</legend>
        {accounts.length > 1 && (
          <div role="group" aria-label={t('collections.accounts')} className="flex flex-col gap-1">
            <span className="text-sm text-muted">{t('collections.accounts')}</span>
            {accounts.map((account) => (
              <label key={account.id} className="flex items-center gap-2 text-sm">
                <Check
                  checked={chosen.has(account.id)}
                  onChange={(checked) =>
                    change({
                      accounts: checked
                        ? [...given.accounts, account.id]
                        : given.accounts.filter((each) => each !== account.id),
                    })
                  }
                  className="size-4"
                />
                {accountName(account)}
              </label>
            ))}
          </div>
        )}
        <Labelled label={t('collections.senders')}>
          {(id) => (
            <Input
              id={id}
              value={senders}
              placeholder={t('collections.sendersExample')}
              onChange={(event) => setSenders(event.target.value)}
            />
          )}
        </Labelled>
        <Labelled label={t('collections.words')}>
          {(id) => (
            <Input
              id={id}
              value={words}
              placeholder={t('collections.wordsExample')}
              onChange={(event) => setWords(event.target.value)}
            />
          )}
        </Labelled>
        <label className="flex items-center gap-2 text-sm">
          <Check
            checked={given.attached}
            onChange={(checked) => change({ attached: checked })}
            className="size-4"
          />
          {t('collections.attached')}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Check
            checked={given.recognise}
            disabled={!ai && !given.recognise}
            onChange={(checked) => change({ recognise: checked })}
            className="size-4"
          />
          {t('collections.recognise')}
        </label>
        <Labelled label={t('collections.since')}>
          {(id) => (
            <Input
              id={id}
              type="date"
              value={given.since}
              max={day(new Date())}
              required
              onChange={(event) => change({ since: event.target.value })}
            />
          )}
        </Labelled>
      </fieldset>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-semibold">{t('collections.goes')}</legend>
        <Labelled label={t('collections.to')}>
          {(id) => <Recipients id={id} people={given.to} onChange={(to) => change({ to })} />}
        </Labelled>
        {accounts.length > 1 && (
          <Labelled label={t('collections.from')}>
            {(id) => (
              <Select
                id={id}
                value={given.account ?? ''}
                onChange={(event) =>
                  change({ account: event.target.value ? Number(event.target.value) : null })
                }
              >
                <option value="">{t('collections.fromDefault')}</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {accountName(account)}
                  </option>
                ))}
              </Select>
            )}
          </Labelled>
        )}
        <div className="flex flex-wrap gap-3">
          <Labelled label={t('collections.day')}>
            {(id) => (
              <Select
                id={id}
                value={given.day}
                onChange={(event) => change({ day: Number(event.target.value) })}
              >
                {DAYS.map((each) => (
                  <option key={each} value={each}>
                    {each}.
                  </option>
                ))}
              </Select>
            )}
          </Labelled>
          <Labelled label={t('collections.hour')}>
            {(id) => (
              <Select
                id={id}
                value={given.hour}
                onChange={(event) => change({ hour: Number(event.target.value) })}
              >
                {HOURS.map((each) => (
                  <option key={each} value={each}>
                    {`${String(each).padStart(2, '0')}:00`}
                  </option>
                ))}
              </Select>
            )}
          </Labelled>
          <Labelled label={t('collections.currency')}>
            {(id) => (
              <Input
                id={id}
                value={given.currency}
                maxLength={3}
                onChange={(event) =>
                  change({ currency: event.target.value.toUpperCase().replace(/[^A-Z]/g, '') })
                }
                className="w-20"
              />
            )}
          </Labelled>
          <Labelled label={t('collections.language')}>
            {(id) => (
              <Select
                id={id}
                value={given.language}
                onChange={(event) => change({ language: event.target.value as Language })}
              >
                {LANGUAGES.map((each) => (
                  <option key={each} value={each}>
                    {LANGUAGE_NAMES[each]}
                  </option>
                ))}
              </Select>
            )}
          </Labelled>
        </div>
        <div role="radiogroup" aria-label={t('collections.sends')} className="flex flex-col gap-1">
          {(['draft', 'send'] as const).map((each) => (
            <label key={each} className="flex items-center gap-2 text-sm">
              <Radio
                name="collection-sends"
                checked={given.sends === each}
                onChange={() => change({ sends: each })}
                className="size-4"
              />
              {t(each === 'draft' ? 'collections.draft' : 'collections.send')}
            </label>
          ))}
        </div>
        <Labelled label={t('collections.text')}>
          {(id) => (
            <TextArea
              id={id}
              rows={4}
              value={given.text}
              onChange={(event) => change({ text: event.target.value })}
            />
          )}
        </Labelled>
      </fieldset>
      <label className="flex items-center gap-2 text-sm">
        <Check
          checked={given.active}
          onChange={(checked) => change({ active: checked })}
          className="size-4"
        />
        {t('collections.active')}
      </label>
      {failure && <p className="text-sm text-danger">{errorMessage(failure, t)}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!ready || unchanged || save.isPending} tone="primary">
          {t('tree.save')}
        </Button>
        <Button onClick={onDone}>{t('tree.cancel')}</Button>
        {collection && (
          <Button onClick={() => setRemoving(true)} className="ml-auto">
            {t('collections.remove')}
          </Button>
        )}
      </div>
      {consentAsked(save.error) && (
        <Modal heading={t('ai.consent.heading')} onClose={() => save.reset()}>
          <p className="text-sm">{t('collections.consent')}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Cancel />
            <Button tone="primary" onClick={() => save.mutate(true)}>
              {t('collections.consentGive')}
            </Button>
          </div>
        </Modal>
      )}
      {removing && (
        <ConfirmDialog
          heading={t('collections.remove')}
          confirmLabel={t('collections.remove')}
          onConfirm={() => remove.mutate()}
          onClose={() => setRemoving(false)}
        >
          {t('collections.removeKeeps')}
        </ConfirmDialog>
      )}
    </form>
  );
}

function ConvertedField({ collection, item }: { collection: Collection; item: CollectionItem }) {
  const { t, language, formatAmount } = useI18n();
  const queryClient = useQueryClient();
  const shown = item.converted === null ? '' : formatAmount(Number(item.converted));
  const [text, setText] = useState(shown);
  const [was, setWas] = useState(shown);
  if (shown !== was) {
    setWas(shown);
    setText(shown);
  }
  const save = useMutation({
    mutationFn: (converted: string | null) =>
      putJson(`/api/collections/${collection.id}/items/${item.id}`, { converted }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: COLLECTIONS }),
  });
  const saved = () => {
    const written =
      language === 'hr' ? text.replace(/[\s.]/g, '').replace(',', '.') : text.replace(/[\s,]/g, '');
    if (text === shown) return;
    save.mutate(written === '' ? null : written);
  };
  return (
    <span className="flex items-center gap-1">
      <Input
        value={text}
        inputMode="decimal"
        aria-label={`${t('collections.converted')} ${item.supplier}`}
        onChange={(event) => setText(event.target.value)}
        onBlur={saved}
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
        className="w-24 text-right"
      />
      <span className="text-muted">{collection.currency}</span>
      {item.rated === 'hand' && <span className="text-muted">{t('collections.byHand')}</span>}
      {save.isError && <span className="text-danger">{errorMessage(save.error, t)}</span>}
    </span>
  );
}

function MonthItems({ collection, month }: { collection: Collection; month: CollectionMonth }) {
  const { t, formatDays, formatAmount } = useI18n();
  const found = useQuery({
    queryKey: [...COLLECTIONS, collection.id, 'months', month.id],
    queryFn: () =>
      getJson<{ items: CollectionItem[] }>(
        `/api/collections/${collection.id}/months/${month.id}/items`,
      ),
  });
  if (!found.data) return <Loading />;
  return (
    <ul className="flex w-full flex-col gap-1 pl-6">
      {found.data.items.map((item) => (
        <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="w-24 text-muted">
            {item.date ? formatDays(item.date, item.date) : ''}
          </span>
          <span className="min-w-0 flex-1 truncate">{item.supplier || item.subject}</span>
          {item.state === 'kept' ? (
            <>
              <span className="w-28 text-right">
                {item.amount === null
                  ? ''
                  : `${formatAmount(Number(item.amount))} ${item.currency}`}
              </span>
              {collection.currency && item.amount !== null && (
                <ConvertedField collection={collection} item={item} />
              )}
              {item.files === 0 && (
                <>
                  <Status state="warning" label={t('collections.unfiled')} />
                  {item.message !== null && item.folder !== null && (
                    <IconLink to={`/mail/${item.folder}/${item.message}`} label={t('mail.text')}>
                      <Mail size={16} aria-hidden />
                    </IconLink>
                  )}
                </>
              )}
            </>
          ) : (
            <Status
              state={
                item.state === 'failed' ? 'critical' : item.state === 'waiting' ? 'busy' : 'off'
              }
              label={
                item.state === 'failed' && item.error
                  ? codeText(item.error, t)
                  : t(`collections.${item.state === 'failed' ? 'missed' : item.state}`)
              }
            />
          )}
        </li>
      ))}
    </ul>
  );
}

function MonthRow({ collection, month }: { collection: Collection; month: CollectionMonth }) {
  const { t, formatDate, formatMonth, formatNumber } = useI18n();
  const queryClient = useQueryClient();
  const [again, setAgain] = useState(false);
  const [open, setOpen] = useState(false);
  const send = useMutation({
    mutationFn: () => postJson(`/api/collections/${collection.id}/months/${month.id}/send`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: COLLECTIONS }),
  });
  const state: { state: State; label: string } = month.failed
    ? { state: 'critical', label: codeText(month.failed, t) }
    : month.asked_at
      ? { state: 'busy', label: t('collections.sending') }
      : month.sent_at
        ? {
            state: 'ok',
            label: t('collections.sentAt').replace('{when}', formatDate(month.sent_at)),
          }
        : month.delivered_at
          ? collection.sends === 'send'
            ? { state: 'busy', label: t('collections.sending') }
            : {
                state: 'ok',
                label: t('collections.draftedAt').replace('{when}', formatDate(month.delivered_at)),
              }
          : month.past
            ? { state: 'warning', label: t('collections.notSent') }
            : {
                state: 'off',
                label: t('collections.dueAt').replace('{when}', formatDate(month.due_at)),
              };
  const counted = (
    [
      ['collections.kept', month.kept],
      ['collections.waiting', month.waiting],
      ['collections.passed', month.passed],
      ['collections.missed', month.missed],
    ] as const
  ).filter(([, count]) => count > 0);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line py-2 text-sm">
      <Unfold open={open} onToggle={() => setOpen(!open)} className="w-32 font-semibold">
        {formatMonth(month.month)}
      </Unfold>
      <span className="text-muted">
        {counted.map(([label, count]) => `${t(label)}: ${formatNumber(count)}`).join(' · ')}
      </span>
      <Status {...state} />
      <span className="ml-auto flex gap-1">
        {month.folder && (
          <Link
            to={nodeHref({ ...month.folder, kind: 'folder' })}
            className={button}
            aria-label={`${t('collections.openFolder')} ${formatMonth(month.month)}`}
          >
            <FolderOpen className="size-4" />
          </Link>
        )}
        {!month.asked_at && (
          <Button
            disabled={send.isPending}
            onClick={() => (month.delivered_at ? setAgain(true) : send.mutate())}
          >
            <Send className="size-4" />
            {t(month.delivered_at ? 'collections.sendAgain' : 'collections.sendNow')}
          </Button>
        )}
      </span>
      {send.isError && <p className="w-full text-danger">{errorMessage(send.error, t)}</p>}
      {open && <MonthItems collection={collection} month={month} />}
      {again && (
        <ConfirmDialog
          heading={t('collections.sendAgain')}
          confirmLabel={t('collections.sendAgain')}
          onConfirm={() => send.mutate()}
          onClose={() => setAgain(false)}
        >
          {formatMonth(month.month)}
        </ConfirmDialog>
      )}
    </li>
  );
}

function CollectionView({ collection, onEdit }: { collection: Collection; onEdit: () => void }) {
  const { t } = useI18n();
  const named = [...collection.senders, ...collection.words].join(', ');
  return (
    <section className="flex flex-col gap-2 rounded border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">{collection.name}</h3>
        {!collection.active && (
          <span className="text-sm text-muted">{t('collections.paused')}</span>
        )}
        <span className="ml-auto flex gap-1">
          {collection.folder && (
            <Link to={nodeHref({ ...collection.folder, kind: 'folder' })} className={button}>
              <FolderOpen className="size-4" />
              {t('collections.openFolder')}
            </Link>
          )}
          {collection.recap && (
            <Link to={nodeHref({ ...collection.recap, kind: 'document' })} className={button}>
              <Sheet className="size-4" />
              {t('collections.recap')}
            </Link>
          )}
          <IconButton label={t('collections.edit')} onClick={onEdit}>
            <Pencil size={16} aria-hidden />
          </IconButton>
        </span>
      </div>
      {named && <p className="truncate text-sm text-muted">{named}</p>}
      {collection.error && <p className="text-sm text-danger">{codeText(collection.error, t)}</p>}
      {collection.months.length > 0 && (
        <ul className="flex flex-col">
          {collection.months.map((month) => (
            <MonthRow key={month.id} collection={collection} month={month} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function Collections() {
  const { t } = useI18n();
  const found = useCollections();
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  if (!found.data)
    return found.isError ? (
      <p className="text-sm text-danger">{errorMessage(found.error, t)}</p>
    ) : (
      <Loading />
    );
  const done = () => setEditing(null);
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      {editing === 'new' ? (
        <CollectionForm collection={null} onDone={done} />
      ) : (
        <Button onClick={() => setEditing('new')} tone="primary" className="self-start">
          <Plus className="size-4" />
          {t('collections.new')}
        </Button>
      )}
      {found.data.collections.map((each) =>
        editing === each.id ? (
          <CollectionForm key={each.id} collection={each} onDone={done} />
        ) : (
          <CollectionView key={each.id} collection={each} onEdit={() => setEditing(each.id)} />
        ),
      )}
    </div>
  );
}

/** Takes the messages chosen into one of the user's collections. */
export function GatherDialog({
  messages,
  onDone,
  onClose,
}: {
  messages: number[];
  onDone: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const found = useCollections();
  const gather = useMessageAction();
  const [into, setInto] = useState<number | null>(null);
  const collections = found.data?.collections ?? [];
  const chosen = into ?? collections[0]?.id ?? null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (chosen === null) return;
    gather.mutate(
      { action: 'mail.gather', messages, parameters: { collection: chosen } },
      { onSuccess: onDone },
    );
  };
  return (
    <Modal heading={t('collections.addTitle')} onClose={onClose}>
      {!found.data ? (
        <Loading />
      ) : collections.length === 0 ? (
        <div className="flex flex-col gap-3 text-sm">
          <p>{t('collections.none')}</p>
          <div className="flex justify-end gap-2">
            <Cancel />
            <Link to="/settings/collections" className={primaryButton}>
              {t('collections.new')}
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <Labelled label={t('collections.into')}>
            {(id) => (
              <Select
                id={id}
                value={chosen ?? ''}
                onChange={(event) => setInto(Number(event.target.value))}
              >
                {collections.map((each) => (
                  <option key={each.id} value={each.id}>
                    {each.name}
                  </option>
                ))}
              </Select>
            )}
          </Labelled>
          {gather.isError && <p className="text-sm text-danger">{errorMessage(gather.error, t)}</p>}
          <div className="flex justify-end gap-2">
            <Cancel />
            <Button type="submit" disabled={gather.isPending} tone="primary">
              {t('collections.addConfirm')}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
