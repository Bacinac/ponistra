import { QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { NavLink, Outlet, useSearchParams } from 'react-router';
import { Brand } from '../Brand';
import { HelpButton } from '../helpKey';
import { LANGUAGES, useI18n } from '../i18n';
import { button, field, primaryButton } from '../styles';
import {
  browser,
  MachineAccount,
  MachineContext,
  MachineError,
  machineApi,
  newMachineQueryClient,
  useMachine,
} from './api';
import { titled } from './names';
import { Failure } from './parts';
import { MACHINE_PAGES } from './routes';

/** The machine's own page: its sign-in, then its pages under one header. The session is the
 * agent's (`/api/session`), and every 401 brings the sign-in back in place of the page, which
 * returns once signed in; a session that came through Ponistra goes back through it instead. */
export function MachinePage() {
  const [client] = useState(newMachineQueryClient);
  return (
    <QueryClientProvider client={client}>
      <Session />
    </QueryClientProvider>
  );
}

type Via = 'local' | 'ponistra';
type Account = { name: string; via: Via };
/** Signed in, or out with the Ponistra whose accounts may sign in, null where none may. */
type Signed = Account | { ponistra: string | null } | 'unknown';

const REFUSALS = ['unavailable', 'expired', 'refused', 'ponistra'] as const;
type Refusal = (typeof REFUSALS)[number];
const ERROR = 'sign_in_error';

/** Where the browser starts a sign-in with Ponistra's accounts, coming back to this page. */
function throughPonistra(): string {
  const search = new URLSearchParams(location.search);
  search.delete(ERROR);
  const query = search.toString();
  const next = `${location.pathname}${query ? `?${query}` : ''}`;
  return `/api/session/ponistra?next=${encodeURIComponent(next)}`;
}

function Session() {
  const { t } = useI18n();
  const client = useQueryClient();
  const [signed, setSigned] = useState<Signed>('unknown');
  const [failed, setFailed] = useState<Error | null>(null);
  const [params, setParams] = useSearchParams();
  const [refusal] = useState<Refusal | null>(() => {
    const given = params.get(ERROR);
    if (given === null) return null;
    return REFUSALS.find((each) => each === given) ?? 'ponistra';
  });
  const via = useRef<Via | null>(null);

  const check = useCallback(() => {
    const out = (ponistra: unknown) =>
      setSigned({ ponistra: typeof ponistra === 'string' && ponistra ? ponistra : null });
    // Nobody signed in is `200 {"account": null}`, or a 401 from an agent older than that.
    machineApi('/api')
      .get<Account | { account: null; ponistra?: string }>('/session')
      .then((found) => {
        if (!('name' in found)) return out(found.ponistra);
        via.current = found.via;
        setSigned(found);
      })
      .catch((error: Error) => {
        if (!(error instanceof MachineError && error.status === 401)) return setFailed(error);
        out(error.answer?.ponistra);
      });
  }, []);

  const api = useMemo(
    () =>
      machineApi('/api', () => {
        if (via.current === 'ponistra') return browser.assign(throughPonistra());
        via.current = null;
        client.clear();
        check();
      }),
    [client, check],
  );

  useEffect(check, [check]);

  useEffect(() => {
    if (!params.has(ERROR)) return;
    setParams(
      (given) => {
        given.delete(ERROR);
        return given;
      },
      { replace: true },
    );
  }, [params, setParams]);

  if (failed) {
    return (
      <main className="mx-auto max-w-md p-8">
        <Failure error={failed} />
      </main>
    );
  }
  if (signed === 'unknown') return <p className="p-8 text-sm text-muted">{t('machine.loading')}</p>;
  if ('ponistra' in signed) {
    return (
      <SignIn
        ponistra={signed.ponistra}
        refusal={refusal}
        signedIn={(found) => {
          via.current = found.via;
          setSigned(found);
        }}
      />
    );
  }
  return (
    <MachineContext value={api}>
      <MachineAccount value={signed.name}>
        <Shell
          account={signed}
          signOut={() => {
            via.current = null;
            api.send('DELETE', '/session').finally(() => {
              client.clear();
              check();
            });
          }}
        />
      </MachineAccount>
    </MachineContext>
  );
}

function SignIn({
  ponistra,
  refusal,
  signedIn,
}: {
  ponistra: string | null;
  refusal: Refusal | null;
  signedIn: (account: Account) => void;
}) {
  const { t } = useI18n();
  const [local, setLocal] = useState(!ponistra);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const waiting = Math.max(0, Math.ceil((until - now) / 1000));
  const shown = wrong ?? (refusal && t(`machine.signIn.error.${refusal}`));

  useEffect(() => {
    if (until <= Date.now()) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [until]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setWrong(null);
    try {
      const response = await fetch('/api/session', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, password }),
      });
      if (response.ok) {
        signedIn(await response.json());
        return;
      }
      if (response.status === 429) {
        const seconds = Number(response.headers.get('Retry-After')) || 60;
        const asked = Date.now();
        setNow(asked);
        setUntil(asked + seconds * 1000);
      } else if (response.status === 401) {
        setWrong(t('machine.signIn.wrong'));
      } else if (response.status === 503) {
        setWrong(t('machine.signIn.noAccount'));
      } else {
        const answer = await response.json().catch(() => null);
        setWrong(answer?.error ?? response.statusText);
      }
    } catch (error) {
      setWrong((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <form onSubmit={submit} className="flex w-full max-w-sm flex-col gap-4">
        <div className="mb-4 flex justify-center">
          <Brand />
        </div>
        <h1 className="text-lg font-semibold">{t('machine.signIn')}</h1>
        {shown && (
          <p role="alert" className="text-sm text-danger">
            {shown}
          </p>
        )}
        {ponistra && (
          <a href={throughPonistra()} className={`${primaryButton} justify-center`}>
            {t('machine.signIn.ponistra')}
          </a>
        )}
        {local ? (
          <>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">{t('machine.signIn.name')}</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="username"
                autoFocus
                required
                className={field}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">{t('machine.signIn.password')}</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
                className={field}
              />
            </label>
            {waiting > 0 && (
              <p role="status" className="text-sm text-danger">
                {t('machine.signIn.wait').replace('{seconds}', String(waiting))}
              </p>
            )}
            <button
              type="submit"
              className={`${ponistra ? button : primaryButton} justify-center`}
              disabled={busy || waiting > 0}
            >
              {t('machine.signIn.submit')}
            </button>
          </>
        ) : (
          <button
            type="button"
            className={`${button} justify-center`}
            onClick={() => setLocal(true)}
          >
            {t('machine.signIn.local')}
          </button>
        )}
        <div className="flex items-center justify-center gap-2">
          <Languages />
          <HelpButton />
        </div>
      </form>
    </main>
  );
}

function Languages() {
  const { t, language, setLanguage } = useI18n();
  return (
    <div role="group" aria-label={t('frame.language')} className="flex justify-center gap-1">
      {LANGUAGES.map((each) => (
        <button
          key={each}
          type="button"
          aria-pressed={language === each}
          onClick={() => setLanguage(each)}
          className="rounded px-2 py-1 text-xs text-muted uppercase hover:bg-hover aria-pressed:font-semibold aria-pressed:text-accent"
        >
          {each}
        </button>
      ))}
    </div>
  );
}

function Shell({ account, signOut }: { account: Account; signOut: () => void }) {
  const { t } = useI18n();
  const machine = useMachine();
  const base = machine.data?.os.variant === 'base';
  const name = machine.data && (machine.data.title ?? titled(machine.data.hostname));

  useEffect(() => {
    document.title = name ? `${name} – Ponistra` : 'Ponistra';
  }, [name]);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line bg-panel px-4 py-2">
        <div className="flex items-center gap-3">
          <Brand compact />
          {name && <span className="text-sm font-semibold">{name}</span>}
        </div>
        <nav
          aria-label={t('machine.pages')}
          className="order-last flex flex-1 basis-full flex-wrap gap-1 md:order-none md:basis-0"
        >
          {MACHINE_PAGES.filter((page) => !page.base || base).map((page) => (
            <NavLink
              key={page.path}
              to={`/${page.path}`}
              end={page.path === ''}
              className="rounded px-3 py-1.5 text-sm hover:bg-hover aria-[current=page]:bg-selected aria-[current=page]:font-semibold aria-[current=page]:text-accent"
            >
              {t(page.label)}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <Languages />
          <HelpButton />
          <span className="text-sm text-muted">
            {account.name} · {t(`machine.via.${account.via}`)}
          </span>
          <button type="button" className={button} onClick={signOut}>
            {t('machine.signOut')}
          </button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-6">
        <Failure error={machine.error} />
        <Outlet />
      </main>
    </div>
  );
}
