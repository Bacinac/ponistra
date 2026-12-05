import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogIn } from 'lucide-react';
import { useState } from 'react';
import { getJson, postJson } from './api';
import { Loading } from './frame';
import { Headed, inline, inlineField } from './headed';
import { isMessageKey, useI18n } from './i18n';
import type { MessageKey } from './i18n/hr';
import { button, compactField, primaryButton } from './styles';
import { codeText, errorMessage } from './tree';
import type { Usage } from './workspaceLimits';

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

interface Accounts {
  engines: Engine[];
  hidden: string[];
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
        ({ engines, hidden }): Accounts => ({ engines: engines ?? [], hidden: hidden ?? [] }),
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
      <h3 className="font-medium">{engine.vendor}</h3>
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

function AccountList({ engines, hidden }: Accounts) {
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
    </div>
  );
}
