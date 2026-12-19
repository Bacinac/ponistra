import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Settings } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Brand } from '../Brand';
import { useI18n } from '../i18n';
import { act, SeatError, type PersonState } from './api';
import { failure } from './failure';
import { networkHeading, useStatus } from './network';
import { Page, Unread, useAction, useSetting } from './rows';
import { Problem } from '../machines/parts';
import { Button, Input } from '../controls';

const PERSON = ['seat', 'person'] as const;

export const usePerson = () => useSetting<PersonState>('person');

export function SignIn({ guest }: { guest?: boolean }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const status = useStatus();
  const networkIssue =
    status.data && status.data.cause !== 'ok' ? t(networkHeading(status.data.cause)) : null;
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const signIn = useMutation<void, Error, void>({
    mutationFn: () => act('person', { account, password, ...(code !== null && { otp: code }) }),
    onError: (error) => {
      if (error instanceof SeatError && error.secondFactor && code === null) setCode('');
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: PERSON }),
  });
  const enterGuest = useMutation({
    mutationFn: () => act('guest', {}),
    onMutate: () => {
      signIn.reset();
      setAccount('');
      setPassword('');
      setCode(null);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: PERSON }),
  });
  const busy = signIn.isPending || enterGuest.isPending;
  const refused = signIn.error ?? enterGuest.error;
  const asked = refused instanceof SeatError && refused.secondFactor && code === '';
  const message =
    refused && !asked
      ? signIn.error && refused instanceof SeatError && refused.status === 403
        ? t(refused.secondFactor ? 'authenticator.invalid' : 'auth.invalid')
        : failure(refused, t, { 503: 'seat.person.unreachable' })
      : null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    enterGuest.reset();
    signIn.mutate();
  };
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-8 px-6 py-8">
      <div className="flex w-full max-w-sm items-center justify-between gap-3">
        <Brand compact />
        <Button
          type="button"
          disabled={busy}
          onClick={() => navigate(networkIssue ? '/settings/network' : '/settings/bluetooth')}
        >
          <Settings size={16} aria-hidden />
          {t('seat.settings')}
        </Button>
      </div>
      <form onSubmit={submit} className="flex w-full max-w-sm flex-col gap-3">
        <h1 className="text-2xl font-semibold">{t('auth.title')}</h1>
        <label className="flex flex-col gap-1 text-sm">
          {t('auth.email')}
          <Input
            type="email"
            autoComplete="username"
            required
            value={account}
            disabled={code !== null}
            onChange={(event) => setAccount(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t('auth.password')}
          <Input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            disabled={code !== null}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {code !== null && (
          <label className="flex flex-col gap-1 text-sm">
            {t('authenticator.code')}
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              autoFocus
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          </label>
        )}
        <Button
          tone="primary"
          className="justify-center"
          type="submit"
          busy={signIn.isPending && t('auth.signingIn')}
          disabled={busy}
        >
          {t('auth.signIn')}
        </Button>
        {guest && code === null && (
          <Button
            type="button"
            className="justify-center"
            disabled={busy}
            onClick={() => enterGuest.mutate()}
          >
            {t('seat.person.guest')}
          </Button>
        )}
        {code !== null && (
          <Button
            onClick={() => {
              setCode(null);
              setPassword('');
              signIn.reset();
            }}
            className="justify-center"
          >
            {t('auth.back')}
          </Button>
        )}
        <Problem message={message ?? networkIssue} />
      </form>
    </main>
  );
}

/** The person at the screen, reached by their name on the taskbar. */
export function PersonPage() {
  const { t } = useI18n();
  const person = usePerson();
  const change = useAction(PERSON);
  const signedIn = person.data?.person;
  return (
    <Page title={signedIn?.name ?? t('seat.page.person')}>
      {!person.data ? (
        <Unread error={person.error} />
      ) : signedIn ? (
        <>
          <p className="text-sm text-muted">{signedIn.account}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={change.isPending}
              onClick={() => change.mutate({ path: 'lock', body: {} })}
            >
              {t('seat.person.lock')}
            </Button>
            <Button
              disabled={change.isPending}
              onClick={() => change.mutate({ path: 'person', body: {}, method: 'DELETE' })}
            >
              {t('auth.signOut')}
            </Button>
          </div>
          <Problem message={change.message} />
        </>
      ) : (
        <p className="text-sm text-muted">{t('seat.person.nobody')}</p>
      )}
    </Page>
  );
}
