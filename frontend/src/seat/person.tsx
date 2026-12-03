import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Brand } from '../Brand';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { button, field, primaryButton } from '../styles';
import { act, SeatError, type PersonState } from './api';
import { failure } from './failure';
import { Reason, useStatus } from './network';
import { ActionButton, Page, Problem, Unread, useAction, useSetting } from './rows';
import { WifiSection } from './wifi';

const PERSON = ['seat', 'person'] as const;

export const usePerson = () => useSetting<PersonState>('person');

/** The screen of a machine joined to a Ponistra while nobody sits at it: one Ponistra password
 * opens it, with the network beside it while Ponistra is out of reach. */
export function SignIn() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const status = useStatus();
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
  const refused = signIn.error;
  const asked = refused instanceof SeatError && refused.secondFactor && code === '';
  const message =
    refused && !asked
      ? refused instanceof SeatError && refused.status === 403
        ? t(refused.secondFactor ? 'authenticator.invalid' : 'auth.invalid')
        : failure(refused, t, { 503: 'seat.person.unreachable' })
      : null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    signIn.mutate();
  };
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col justify-center gap-8 px-6 py-8">
      <Brand />
      <form onSubmit={submit} className="flex w-full max-w-sm flex-col gap-3">
        <h1 className="text-2xl font-semibold">{t('auth.title')}</h1>
        <label className="flex flex-col gap-1 text-sm">
          {t('auth.email')}
          <input
            type="email"
            autoComplete="username"
            required
            value={account}
            disabled={code !== null}
            onChange={(event) => setAccount(event.target.value)}
            className={field}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t('auth.password')}
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            disabled={code !== null}
            onChange={(event) => setPassword(event.target.value)}
            className={field}
          />
        </label>
        {code !== null && (
          <label className="flex flex-col gap-1 text-sm">
            {t('authenticator.code')}
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              autoFocus
              value={code}
              onChange={(event) => setCode(event.target.value)}
              className={field}
            />
          </label>
        )}
        <ActionButton
          type="submit"
          label={t('auth.signIn')}
          busy={signIn.isPending && t('auth.signingIn')}
          disabled={signIn.isPending}
          look={`${primaryButton} justify-center py-2 text-base`}
        />
        {code !== null && (
          <button
            type="button"
            className={`${button} justify-center`}
            onClick={() => {
              setCode(null);
              setPassword('');
              signIn.reset();
            }}
          >
            {t('auth.back')}
          </button>
        )}
        <Problem message={message} />
      </form>
      {status.data && status.data.cause !== 'ok' && (
        <Headed heading={t('seat.page.network')}>
          <Reason status={status} />
          <WifiSection />
        </Headed>
      )}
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
            <ActionButton
              label={t('seat.person.lock')}
              disabled={change.isPending}
              onClick={() => change.mutate({ path: 'lock', body: {} })}
            />
            <ActionButton
              label={t('auth.signOut')}
              disabled={change.isPending}
              onClick={() => change.mutate({ path: 'person', body: {}, method: 'DELETE' })}
            />
          </div>
          <Problem message={change.message} />
        </>
      ) : (
        <p className="text-sm text-muted">{t('seat.person.nobody')}</p>
      )}
    </Page>
  );
}
