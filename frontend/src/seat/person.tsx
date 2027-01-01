import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Lock, LogOut, Settings, UserRound, UsersRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import inverse from '../assets/brand/logo-inverse.svg';
import { Clock, Wallpaper } from './appearance';
import { useI18n } from '../i18n';
import { Qr } from '../qr';
import { act, SeatError, type SeatPasskey } from './api';
import { failure } from './failure';
import { Page, Unread } from './rows';
import { networkHeading, useAction, useAppearance, usePerson, useStatus } from './seatData';
import { Problem } from '../machines/parts';
import { Button, IconButton, Input } from '../controls';

const PERSON = ['seat', 'person'] as const;

export function SignIn({ guest }: { guest?: boolean }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const status = useStatus();
  const networkIssue =
    status.data && status.data.cause !== 'ok' ? t(networkHeading(status.data.cause)) : null;
  const appearance = useAppearance();
  const [entering, setEntering] = useState(false);
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [passkey, setPasskey] = useState<SeatPasskey>();
  const signIn = useMutation<void, Error, void>({
    mutationFn: () =>
      act('person', {
        account,
        password,
        ...(code ? { otp: code } : passkey && { approval: passkey.secret }),
      }),
    onError: (error) => {
      if (!(error instanceof SeatError)) return;
      if (error.approvalStatus === 'expired') {
        setPasskey(undefined);
        setPassword('');
        setCode(null);
      } else if (error.secondFactor && code === null) {
        setPasskey(error.passkey);
        setCode('');
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: PERSON }),
  });
  const enterGuest = useMutation({
    mutationFn: () => act('guest', {}),
    onMutate: () => {
      signIn.reset();
      setAccount('');
      setPassword('');
      setPasskey(undefined);
      setCode(null);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: PERSON }),
  });
  const busy = signIn.isPending || enterGuest.isPending;
  const refused = signIn.error ?? enterGuest.error;
  const asked = refused instanceof SeatError && refused.secondFactor && code === '';
  const message =
    refused instanceof SeatError && refused.approvalStatus
      ? t(refused.approvalStatus === 'expired' ? 'error.seat_expired' : 'seat.pending')
      : refused && !asked
        ? signIn.error && refused instanceof SeatError && refused.status === 403
          ? t(refused.secondFactor ? 'authenticator.invalid' : 'auth.invalid')
          : failure(refused, t, { 503: 'seat.person.unreachable' })
        : null;
  function back() {
    if (busy) return;
    if (code === null) {
      setEntering(false);
      setAccount('');
    }
    setCode(null);
    setPasskey(undefined);
    setPassword('');
    signIn.reset();
    enterGuest.reset();
  }
  const guestButton = guest && code === null && (
    <Button
      type="button"
      className="justify-center"
      disabled={busy}
      onClick={() => enterGuest.mutate()}
    >
      <UsersRound size={18} aria-hidden />
      {t('seat.person.guest')}
    </Button>
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    enterGuest.reset();
    signIn.mutate();
  };
  return (
    <main
      className="seat-signin relative isolate flex min-h-dvh flex-col"
      onKeyDown={(event) => {
        if (entering && event.key === 'Escape') back();
      }}
    >
      {appearance.data && <Wallpaper paper={appearance.data.sign_in} />}
      <header className="relative flex items-center justify-between gap-4">
        <img alt={t('machine.ponistra')} src={inverse} className="w-[min(42vw,13rem)]" />
        <IconButton
          disabled={busy}
          onClick={() => navigate(networkIssue ? '/settings/network' : '/settings/bluetooth')}
          label={t('seat.settings')}
        >
          <Settings size={16} aria-hidden />
        </IconButton>
      </header>
      <div className="seat-entry relative flex grow flex-col justify-center">
        {!entering ? (
          <>
            <h1 className="sr-only">{t('auth.title')}</h1>
            <Clock />
            <div className="seat-actions flex flex-wrap gap-3">
              <Button
                autoFocus
                disabled={busy}
                onClick={() => {
                  enterGuest.reset();
                  setEntering(true);
                }}
              >
                <UserRound size={18} aria-hidden />
                {t('auth.signIn')}
              </Button>
              {guestButton}
            </div>
            {(message || networkIssue) && (
              <div className="seat-warning">
                <Problem message={message ?? networkIssue} />
              </div>
            )}
          </>
        ) : (
          <form
            onSubmit={submit}
            className="flex w-full max-w-sm flex-col gap-3 rounded-2xl bg-raised p-6 text-ink shadow-xl"
          >
            <h1 className="text-2xl font-semibold">{t('auth.title')}</h1>
            <label className="flex flex-col gap-1 text-sm">
              {t('auth.email')}
              <Input
                autoFocus
                type="email"
                autoComplete="username"
                required
                value={account}
                disabled={code !== null}
                onChange={(event) => setAccount(event.target.value)}
              />
            </label>
            {!passkey && (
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
            )}
            {passkey && (
              <div className="flex flex-col items-center gap-2 text-sm">
                <Qr text={passkey.url} label={t('machine.signIn.ponistra')} />
                <span className="break-all font-mono">{passkey.url}</span>
              </div>
            )}
            {code !== null && (!passkey || passkey.otp) && (
              <label className="flex flex-col gap-1 text-sm">
                {t('authenticator.code')}
                <Input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required={!passkey}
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
            {guestButton}
            <Button onClick={back} disabled={busy} className="justify-center">
              {t('auth.back')}
            </Button>
            <Problem message={message ?? networkIssue} />
          </form>
        )}
        {appearance.error && (
          <div className="seat-warning">
            <Unread error={appearance.error} />
          </div>
        )}
      </div>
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
        <section className="ponistra-card flex flex-col gap-5 p-5">
          <p className="flex items-center gap-3 break-all">
            <span className="ponistra-symbol">
              <UserRound size={20} aria-hidden />
            </span>
            {signedIn.account}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={change.isPending}
              onClick={() => change.mutate({ path: 'lock', body: {} })}
            >
              <Lock size={16} aria-hidden />
              {t('seat.person.lock')}
            </Button>
            <Button
              disabled={change.isPending}
              onClick={() => change.mutate({ path: 'person', body: {}, method: 'DELETE' })}
            >
              <LogOut size={16} aria-hidden />
              {t('auth.signOut')}
            </Button>
          </div>
          <Problem message={change.message} />
        </section>
      ) : (
        <p className="text-sm text-muted">{t('seat.person.nobody')}</p>
      )}
    </Page>
  );
}
