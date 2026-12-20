import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, LogIn, Star, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { getJson, postJson } from './api';
import { ConfirmDialog } from './dialogs';
import { Loading } from './frame';
import { Headed, inline, inlineField } from './headed';
import { isMessageKey, useI18n } from './i18n';
import type { MessageKey } from './i18n/hr';
import { ActionsMenu, MenuItem, MenuSeparator } from './menu';
import { button, compactField, primaryButton } from './styles';
import { codeText, errorMessage } from './tree';
import type { Account, Usage } from './workspaceLimits';

/** An engine a chat may run on, as the workspace last found it (SA4). */
export interface Engine {
  name: string;
  title: string;
  vendor: string;
  installed: boolean;
  /** Null until the workspace has asked it. */
  signedIn: boolean | null;
  plan: string | null;
  usage: Usage | null;
  /** A sign-in under way: the address to open once the engine said it, and whether the address
      the browser brought back is being taken. */
  signing: { url: string | null; finishing: boolean } | null;
  refused: string | null;
}

export const STANDARD = 'claude';

/** Why the workspace refused an engine's chat or sign-in, in the owner's words. */
export function refusedText(code: string, t: (key: MessageKey) => string): string {
  const key = `workspace.refused.${code}`;
  return isMessageKey(key) ? t(key) : codeText(code, t);
}

/** The engines whose plan's limits stand in the side bar of Projects: signed in and not hidden
    (SA9). */
export function shownLimits(engines: Engine[], hidden: string[]): Engine[] {
  return engines.filter((engine) => engine.signedIn && !hidden.includes(engine.name));
}

const ACCOUNTS = ['workspace', 'engines'];

/** A Claude account being added: its name, the address of its sign-in once said, whether the code
    is being taken, and why it was refused (PJ17). */
interface Adding {
  name: string;
  url: string | null;
  finishing: boolean;
  refused: string | null;
}

export interface RoleChoice {
  engine: string;
  model: string;
  effort?: string | null;
}

export interface RoundFavorite {
  id: string;
  name: string;
  coordinator: RoleChoice;
  worker: RoleChoice;
}

export function roleLabel(role: RoleChoice) {
  return [role.engine, role.model, role.effort].filter(Boolean).join(' · ');
}

export interface Defaults {
  favorites?: RoundFavorite[];
  projectFavorites?: Record<string, string>;
  chat: string | null;
  coordinator: string | null;
  /** The effort each model thinks at unless a chat's owner chose one, by `<engine>/<model>`. */
  efforts?: Record<string, string>;
}

/** A model a chat may run on, as the workspace lists it, with the efforts it may think at. */
interface Model {
  engine: string;
  value: string;
  name: string;
  standard?: boolean;
  efforts?: { value: string; name: string }[];
  effort?: string | null;
}

interface Accounts {
  engines: Engine[];
  hidden: string[];
  accounts: Account[];
  adding: Adding | null;
  models: Model[];
  defaults: Defaults;
}

interface Signed {
  state: string;
  error: string | null;
}

function useAccounts() {
  return useQuery({
    queryKey: ACCOUNTS,
    queryFn: () =>
      getJson<Partial<Accounts>>('/api/workspace/projects').then(
        ({ engines, hidden, accounts, adding, models, defaults }): Accounts => ({
          engines: engines ?? [],
          hidden: hidden ?? [],
          accounts: accounts ?? [],
          adding: adding ?? null,
          models: models ?? [],
          defaults: defaults ?? { chat: null, coordinator: null },
        }),
      ),
  });
}

/** Starts an engine's sign-in by its own flow, or ends it with what the browser brought back. */
function useSignIn() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ name, address }: { name: string; address?: string }) =>
      postJson<Signed>('/api/workspace/commands', {
        kind: 'signin',
        text: name,
        ...(address && { address }),
      }),
    onSettled: () => client.invalidateQueries({ queryKey: ['workspace'] }),
  });
}

function SignIn({
  engine,
  signIn,
  onClose,
}: {
  engine: Engine;
  signIn: ReturnType<typeof useSignIn>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [address, setAddress] = useState('');
  const url = engine.signing?.url ?? null;
  const starting = !url && (signIn.isPending || Boolean(engine.signing));
  const busy = signIn.isPending || Boolean(engine.signing?.finishing);
  const failed = signIn.data?.state === 'failed' ? (signIn.data.error ?? 'unexpected') : null;
  const refused = failed ?? engine.refused;
  return (
    <section
      aria-label={engine.vendor}
      className="flex flex-col gap-2 border-b border-line pb-3 text-sm"
    >
      <h3 className="ponistra-section flex items-center gap-2">
        <span className="ponistra-symbol">
          <Bot size={18} aria-hidden />
        </span>
        {engine.vendor}
      </h3>
      {url && (
        <a href={url} target="_blank" rel="noreferrer" className="self-start text-link underline">
          {t('workspace.engines.open')}
        </a>
      )}
      <form
        className={inline}
        onSubmit={(event) => {
          event.preventDefault();
          if (address.trim()) signIn.mutate({ name: engine.name, address: address.trim() });
        }}
      >
        {url && (
          <label className={inlineField}>
            {t('workspace.engines.address')}
            <input
              required
              autoFocus
              spellCheck={false}
              value={address}
              disabled={busy}
              onChange={(event) => setAddress(event.target.value)}
              className={compactField}
            />
          </label>
        )}
        <button type="button" onClick={onClose} className={button}>
          {t('tree.cancel')}
        </button>
        {url ? (
          <button
            type="submit"
            disabled={busy || !address.trim()}
            aria-busy={busy}
            className={primaryButton}
          >
            {t('workspace.engines.finish')}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => signIn.mutate({ name: engine.name })}
            disabled={starting}
            aria-busy={starting}
            className={primaryButton}
          >
            <LogIn size={16} aria-hidden />
            {t('workspace.engines.signIn')}
          </button>
        )}
      </form>
      {refused && <p className="text-danger">{refusedText(refused, t)}</p>}
      {signIn.isError && <p className="text-danger">{errorMessage(signIn.error, t)}</p>}
    </section>
  );
}

function AccountList({ engines, hidden }: Pick<Accounts, 'engines' | 'hidden'>) {
  const { t } = useI18n();
  const client = useQueryClient();
  const signIn = useSignIn();
  const others = engines.filter((engine) => !engine.signedIn);
  const [adding, setAdding] = useState<string | null>(
    () => others.find((engine) => engine.signing)?.name ?? null,
  );
  const shown = useMutation({
    mutationFn: (asked: { name: string; limits: boolean }) =>
      postJson<void>('/api/workspace/engines', asked),
    onSettled: () => client.invalidateQueries({ queryKey: ['workspace'] }),
  });
  const signed = engines.filter((engine) => engine.signedIn);
  const added = others.find((engine) => engine.name === adding) ?? null;
  const add = (name: string) => {
    setAdding(name);
    signIn.reset();
    signIn.mutate({ name });
  };
  return (
    <Headed
      heading={t('settings.engines')}
      action={
        others.length > 0 && (
          <select
            value=""
            aria-label={t('workspace.engines.add')}
            disabled={Boolean(added)}
            onChange={(event) => add(event.target.value)}
            className={compactField}
          >
            <option value="" disabled>
              {t('workspace.engines.add')}
            </option>
            {others.map((engine) => (
              <option key={engine.name} value={engine.name}>
                {engine.vendor}
              </option>
            ))}
          </select>
        )
      }
    >
      {added && (
        <SignIn
          key={added.name}
          engine={added}
          signIn={signIn}
          onClose={() => {
            setAdding(null);
            signIn.reset();
          }}
        />
      )}
      {signed.length === 0 ? (
        <p className="text-sm text-muted">{t('workspace.engines.none')}</p>
      ) : (
        <ul aria-label={t('settings.engines')} className="flex flex-col">
          {signed.map((engine) => (
            <li
              key={engine.name}
              className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2 pl-2"
            >
              <span className="min-w-0 flex-1 truncate">{engine.vendor}</span>
              <span className="truncate text-sm text-muted">
                {[engine.title, engine.plan].filter(Boolean).join(' · ')}
              </span>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={!hidden.includes(engine.name)}
                  disabled={shown.isPending}
                  onChange={(event) =>
                    shown.mutate({ name: engine.name, limits: event.target.checked })
                  }
                />
                {t('workspace.engines.limits')}
              </label>
            </li>
          ))}
        </ul>
      )}
      {shown.isError && <p className="text-sm text-danger">{errorMessage(shown.error, t)}</p>}
    </Headed>
  );
}

/** Adds a Claude account by its own sign-in: the name first, then the code its page shows. */
function useAdding() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (asked: { account: string } | { address: string } | { cancel: true }) =>
      postJson<Signed>('/api/workspace/commands', { kind: 'signin', text: STANDARD, ...asked }),
    onSettled: () => client.invalidateQueries({ queryKey: ['workspace'] }),
  });
}

function AddingAccount({
  adding,
  add,
  onClose,
}: {
  adding: Adding | null;
  add: ReturnType<typeof useAdding>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const url = adding?.url ?? null;
  const busy = add.isPending || Boolean(adding?.finishing) || (Boolean(adding) && !url);
  const failed = add.data?.state === 'failed' ? (add.data.error ?? 'unexpected') : null;
  const refused = failed ?? adding?.refused ?? null;
  const cancel = () => {
    if (adding) add.mutate({ cancel: true });
    onClose();
  };
  return (
    <div className="flex flex-col gap-2 text-sm">
      {url && (
        <a href={url} target="_blank" rel="noreferrer" className="self-start text-link underline">
          {t('workspace.engines.open')}
        </a>
      )}
      <form
        className={inline}
        onSubmit={(event) => {
          event.preventDefault();
          if (url) {
            if (address.trim()) add.mutate({ address: address.trim() });
          } else if (name.trim()) add.mutate({ account: name.trim() });
        }}
      >
        {url ? (
          <label className={inlineField}>
            {t('workspace.engines.address')}
            <input
              required
              autoFocus
              spellCheck={false}
              value={address}
              disabled={busy}
              onChange={(event) => setAddress(event.target.value)}
              className={compactField}
            />
          </label>
        ) : (
          <label className={inlineField}>
            {t('workspace.accounts.name')}
            <input
              required
              autoFocus
              maxLength={40}
              value={adding?.name ?? name}
              disabled={busy}
              onChange={(event) => setName(event.target.value)}
              className={compactField}
            />
          </label>
        )}
        <button type="button" onClick={cancel} className={button}>
          {t('tree.cancel')}
        </button>
        <button
          type="submit"
          disabled={busy || !(url ? address.trim() : name.trim())}
          aria-busy={busy}
          className={primaryButton}
        >
          {url ? (
            t('workspace.engines.finish')
          ) : (
            <>
              <LogIn size={16} aria-hidden />
              {t('workspace.engines.signIn')}
            </>
          )}
        </button>
      </form>
      {refused && <p className="text-danger">{refusedText(refused, t)}</p>}
      {add.isError && <p className="text-danger">{errorMessage(add.error, t)}</p>}
    </div>
  );
}

/** The Claude accounts chats run on, each added by its own sign-in, and the default among them
    (PJ17). */
function ClaudeAccounts({ accounts, adding }: Pick<Accounts, 'accounts' | 'adding'>) {
  const { t } = useI18n();
  const client = useQueryClient();
  const add = useAdding();
  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState<Account | null>(null);
  const settled = () => client.invalidateQueries({ queryKey: ['workspace'] });
  const standard = useMutation({
    mutationFn: (key: string) => postJson<void>('/api/workspace/account', { key, standard: true }),
    onSettled: settled,
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      postJson<Signed>('/api/workspace/commands', { kind: 'account', text: id, remove: true }),
    onSettled: settled,
  });
  const shown = open || Boolean(adding);
  return (
    <Headed
      heading={t('workspace.accounts')}
      action={
        <button
          type="button"
          disabled={shown}
          onClick={() => {
            add.reset();
            setOpen(true);
          }}
          className={button}
        >
          {t('workspace.accounts.add')}
        </button>
      }
    >
      {shown && (
        <AddingAccount
          adding={adding}
          add={add}
          onClose={() => {
            setOpen(false);
            add.reset();
          }}
        />
      )}
      {accounts.length === 0 ? (
        <p className="text-sm text-muted">{t('workspace.accounts.none')}</p>
      ) : (
        <ul aria-label={t('workspace.accounts')} className="flex flex-col">
          {accounts.map((account) => (
            <li
              key={account.id}
              className="flex min-w-0 items-center gap-x-3 border-b border-line py-2 pl-2"
            >
              <span className="min-w-0 flex-1 truncate">{account.name}</span>
              <span className="truncate text-sm text-muted">
                {[
                  account.active && t('workspace.accounts.active'),
                  account.standard && t('workspace.accounts.standard'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              <ActionsMenu>
                <MenuItem
                  icon={Star}
                  label={t('workspace.accounts.makeStandard')}
                  disabled={account.standard || standard.isPending}
                  onSelect={() => standard.mutate(account.id)}
                />
                <MenuSeparator />
                <MenuItem
                  icon={Trash2}
                  label={t('workspace.accounts.remove')}
                  disabled={remove.isPending}
                  onSelect={() => setRemoving(account)}
                />
              </ActionsMenu>
            </li>
          ))}
        </ul>
      )}
      {standard.isError && <p className="text-sm text-danger">{errorMessage(standard.error, t)}</p>}
      {remove.isError && <p className="text-sm text-danger">{errorMessage(remove.error, t)}</p>}
      {removing && (
        <ConfirmDialog
          heading={t('workspace.accounts.removeTitle')}
          confirmLabel={t('workspace.accounts.remove')}
          onConfirm={() => remove.mutate(removing.id)}
          onClose={() => setRemoving(null)}
        >
          <strong>{removing.name}</strong> {t('workspace.accounts.removeWarning')}
        </ConfirmDialog>
      )}
    </Headed>
  );
}

function SavedFavorites({ defaults }: Pick<Accounts, 'defaults'>) {
  const { t } = useI18n();
  const client = useQueryClient();
  const [removing, setRemoving] = useState<RoundFavorite | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) =>
      postJson('/api/workspace/defaults', { favorite: { action: 'remove', id } }),
    onSettled: () => client.invalidateQueries({ queryKey: ['workspace'] }),
  });
  if (!defaults.favorites?.length) return null;
  return (
    <Headed heading={t('workspace.favorites')}>
      <ul className="divide-y divide-line">
        {defaults.favorites.map((saved) => {
          const pinned = Object.entries(defaults.projectFavorites ?? {})
            .filter(([, id]) => id === saved.id)
            .map(([folder]) => folder.split('/').at(-1));
          const label = t('workspace.removeFavorite').replace('{name}', saved.name);
          return (
            <li key={saved.id} className="flex items-center gap-3 py-2 text-sm">
              <Star size={16} aria-hidden />
              <div className="min-w-0 flex-1 break-words">
                <strong>{saved.name}</strong>
                {pinned.length > 0 && (
                  <span className="ml-2 text-xs text-muted">{pinned.join(', ')}</span>
                )}
                <div>
                  {t('workspace.coordinator')} · {roleLabel(saved.coordinator)}
                </div>
                <div>
                  {t('workspace.workers')} · {roleLabel(saved.worker)}
                </div>
              </div>
              <button
                type="button"
                className={button}
                aria-label={label}
                title={label}
                disabled={!!pinned.length || remove.isPending}
                onClick={() => setRemoving(saved)}
              >
                <Trash2 size={16} aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
      {remove.isError && <p className="text-sm text-danger">{errorMessage(remove.error, t)}</p>}
      {removing && (
        <ConfirmDialog
          heading={t('workspace.removeFavorite').replace('{name}', removing.name)}
          confirmLabel={t('workspace.accounts.remove')}
          onConfirm={() => remove.mutate(removing.id)}
          onClose={() => setRemoving(null)}
        >
          <strong>{removing.name}</strong>
        </ConfirmDialog>
      )}
    </Headed>
  );
}

const ROLES = [
  ['chat', 'workspace.defaults.chat'],
  ['coordinator', 'workspace.defaults.coordinator'],
] as const;

/** The Claude models new chats and rounds' coordinators start on unless chosen (PJ30). */
function DefaultModels({ models, defaults }: Pick<Accounts, 'models' | 'defaults'>) {
  const { t } = useI18n();
  const client = useQueryClient();
  const claude = models.filter((model) => model.engine === STANDARD);
  const standard = claude.find((model) => model.standard)?.value ?? '';
  const chosen = useMutation({
    mutationFn: (asked: Partial<Defaults>) => postJson<Defaults>('/api/workspace/defaults', asked),
    onSettled: () => client.invalidateQueries({ queryKey: ['workspace'] }),
  });
  if (!claude.length) return null;
  return (
    <Headed heading={t('workspace.defaults')}>
      <div className="flex flex-col gap-2">
        {ROLES.map(([role, label]) => (
          <label key={role} className={inlineField}>
            {t(label)}
            <select
              value={defaults[role] ?? standard}
              disabled={chosen.isPending}
              onChange={(event) => chosen.mutate({ [role]: event.target.value })}
              className={compactField}
            >
              {claude.map((model) => (
                <option key={model.value} value={model.value}>
                  {model.name}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      {chosen.isError && <p className="text-sm text-danger">{errorMessage(chosen.error, t)}</p>}
    </Headed>
  );
}

/** The effort each model of a signed-in engine thinks at unless a chat's owner chooses one; none
    leaves it at its engine's own. */
function DefaultEfforts({ engines, models }: Pick<Accounts, 'engines' | 'models'>) {
  const { t } = useI18n();
  const client = useQueryClient();
  const chosen = useMutation({
    mutationFn: (efforts: Record<string, string | null>) =>
      postJson<Defaults>('/api/workspace/defaults', { efforts }),
    onSettled: () => client.invalidateQueries({ queryKey: ['workspace'] }),
  });
  const offered = engines
    .filter((engine) => engine.signedIn)
    .map((engine) => ({
      engine,
      models: models.filter((model) => model.engine === engine.name && model.efforts?.length),
    }))
    .filter(({ models }) => models.length);
  if (!offered.length) return null;
  return (
    <Headed heading={t('workspace.defaults.effort')}>
      <div className="flex flex-col gap-2">
        {offered.flatMap(({ engine, models }) =>
          models.map((model) => (
            <label key={`${engine.name}/${model.value}`} className={inlineField}>
              {offered.length > 1 ? `${engine.title} · ${model.name}` : model.name}
              <select
                value={model.effort ?? ''}
                disabled={chosen.isPending}
                onChange={(event) =>
                  chosen.mutate({ [`${engine.name}/${model.value}`]: event.target.value || null })
                }
                className={compactField}
              >
                <option value="">{t('workspace.effort.own')}</option>
                {model.efforts?.map((effort) => (
                  <option key={effort.value} value={effort.value}>
                    {effort.name}
                  </option>
                ))}
              </select>
            </label>
          )),
        )}
      </div>
      {chosen.isError && <p className="text-sm text-danger">{errorMessage(chosen.error, t)}</p>}
    </Headed>
  );
}

/** Settings → Engines: the engines' accounts, each added by its own sign-in, and whether its plan's
    limits stand in the side bar of Projects (SA9). */
export function EngineAccounts() {
  const { t } = useI18n();
  const accounts = useAccounts();
  if (!accounts.data)
    return accounts.isError ? (
      <p className="text-sm text-danger">{errorMessage(accounts.error, t)}</p>
    ) : (
      <Loading />
    );
  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <AccountList {...accounts.data} />
      {accounts.data.engines.some((engine) => engine.name === STANDARD && engine.installed) && (
        <ClaudeAccounts {...accounts.data} />
      )}
      <SavedFavorites defaults={accounts.data.defaults} />
      <DefaultModels {...accounts.data} />
      <DefaultEfforts {...accounts.data} />
    </div>
  );
}
