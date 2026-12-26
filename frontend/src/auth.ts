import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Language } from './i18n';
import type { CallChoices } from './camera';
import type { PageTheme, Theme } from './theme';
import { getJson, postJson, unavailable } from './api';
import type { MessageKey } from './i18n/hr';

export interface User {
  id: number;
  email: string;
  name: string;
}

export interface Me extends User {
  is_admin: boolean;
  /** Someone outside the installation, in by a link of their own and reaching only what was
      shared with them (D39). */
  visitor: boolean;
  /** The installation's code workspace (D34) when the user holds it: here, behind PONISTRA's own
      door, or elsewhere at an address with a door of its own. */
  workspace: boolean;
  language: Language | '';
  theme: Theme | '';
  projects_theme: PageTheme | '';
  meetings_theme: PageTheme | '';
  sign_in: SignIn | '';
  /** What a call does with the camera and the microphone, what was never chosen left out. */
  call: Partial<CallChoices>;
  /** The user's own picture behind them in a call, by its bytes' SHA-256. */
  backdrop: string | null;
}

/** What a session signed in with a password must add before anything else: the passkey the
    policy holds the user to, or a second factor they have none of. */
export type Owed = 'passkey' | 'factor';

export interface Session {
  user: Me | null;
  due: Owed | null;
  setup: boolean;
  /** Where the installation is reached from outside, as its own links carry it. */
  site: string;
  /** Whether the installation offers passkeys to sign in with. */
  passkeys: boolean;
  /** What a password that was right waits for before it signs in. */
  second_factor: { code: boolean; passkey: boolean } | null;
  /** The outside providers one may sign in at, offered while nobody is signed in (U1). */
  providers: Provider[];
}

export interface Provider {
  id: number;
  name: string;
}

const ANSWERED = 'sign_in';
const REFUSALS = [
  'no_account',
  'no_email',
  'outside_domains',
  'unverified_email',
  'inactive',
  'visitor',
  'unknown_attempt',
  'expired_attempt',
  'provider_refused',
  'provider_unreachable',
  'someone_else',
] as const;

/** Where a provider is asked who the user is, the browser coming back to `next`. */
export function providerStart(provider: Provider, next: string, confirm = false): string {
  const asked = new URLSearchParams({ next });
  if (confirm) asked.set('confirm', '1');
  return `/api/identity/providers/${provider.id}/start?${asked}`;
}

/** The refusal a provider's sign-in came back with. */
export function answerOf(): string | null {
  return new URL(location.href).searchParams.get(ANSWERED);
}

export function dropAnswer(): void {
  const address = new URL(location.href);
  if (!address.searchParams.has(ANSWERED)) return;
  address.searchParams.delete(ANSWERED);
  history.replaceState(history.state, '', address);
}

export function refusalText(code: string, t: (key: MessageKey) => string): string {
  const known = REFUSALS.find((each) => each === code);
  return t(known ? `auth.refused.${known}` : 'auth.refused');
}

export const SESSION_KEY = ['session'];
const AWAITED = 5000;

export type SignIn = 'password' | 'passkey';

const SIGN_IN_KEY = 'ponistra.signIn';

/** What the account chose to sign in with, which the browser holds for the sign-in page. */
export function keepSignIn(chosen: SignIn | ''): void {
  try {
    localStorage.setItem(SIGN_IN_KEY, chosen);
  } catch {
    return;
  }
}

export function keptSignIn(): SignIn | '' {
  try {
    const kept = localStorage.getItem(SIGN_IN_KEY);
    return kept === 'password' || kept === 'passkey' ? kept : '';
  } catch {
    return '';
  }
}

/** Whether the one signed in came from outside, by a link (D39). */
export function useVisitor(): boolean {
  return Boolean(useSession().data?.user?.visitor);
}

export function useSession() {
  return useQuery({
    queryKey: SESSION_KEY,
    queryFn: () => getJson<Session>('/api/auth/session'),
    refetchInterval: (query) =>
      query.state.status === 'error' && unavailable(query.state.error) ? AWAITED : false,
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => postJson<Session>('/api/auth/logout'),
    onSuccess: (session) => {
      // clear() would take the session's query from under App, whose observer would stay on the
      // removed query and go on showing the page of the user who just left.
      queryClient.setQueryData(SESSION_KEY, session);
      queryClient.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== SESSION_KEY[0] });
      if ('clearAppBadge' in navigator) void navigator.clearAppBadge();
    },
  });
}
