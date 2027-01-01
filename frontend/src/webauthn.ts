import { ApiError, postJson } from './api';
import type { MessageKey } from './i18n/hr';
import { errorMessage } from './tree';

export interface Passkey {
  id: number;
  name: string;
  created_at: string;
  used_at: string | null;
}

export const PASSKEYS = ['passkeys'];

export const passkeysWork =
  typeof PublicKeyCredential !== 'undefined' &&
  'parseRequestOptionsFromJSON' in PublicKeyCredential;

/** What the person reads when the browser or the server turned a passkey down. */
export function passkeyMessage(error: Error, t: (key: MessageKey) => string): string {
  if (error.name === 'NotAllowedError') return t('passkeys.cancelled');
  if (error.name === 'InvalidStateError') return t('passkeys.kept');
  if (error.name === 'NotSupportedError') return t('passkeys.unsupported');
  return errorMessage(error, t);
}

/** A refusal sooner than this came from the browser, not the person, who could not have
 * answered the device's prompt by then. */
const AT_ONCE = 1000;
const LET_GO = 300;

async function answered(
  path: string,
  request: CredentialRequestOptions = {},
): Promise<PublicKeyCredential> {
  const options = await postJson<PublicKeyCredentialRequestOptionsJSON>(path);
  const asked = { ...request, publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(options) };
  const began = performance.now();
  try {
    return (await navigator.credentials.get(asked)) as PublicKeyCredential;
  } catch (error) {
    // The platform lets go of a withdrawn request (the list under the email field) a moment after
    // the page hears it end, and until then refuses the button's at once (Windows Hello, Android).
    if (
      request.mediation === 'conditional' ||
      !(error instanceof DOMException) ||
      performance.now() - began > AT_ONCE
    )
      throw error;
    await new Promise((resolve) => setTimeout(resolve, LET_GO));
    return (await navigator.credentials.get(asked)) as PublicKeyCredential;
  }
}

export async function passkeySignIn<T>(): Promise<T> {
  return signedInBy<T>(await answered('/api/auth/passkey/options'));
}

/** Has the browser offer the device's passkeys in the list under the email field, and signs in
 * with the one the person picks; null where the browser offers none or the offer was withdrawn. */
export async function passkeyOffered<T>(withdrawn: AbortSignal): Promise<T | null> {
  if (withdrawn.aborted || !(await PublicKeyCredential.isConditionalMediationAvailable())) {
    return null;
  }
  let answer: PublicKeyCredential;
  try {
    answer = await answered('/api/auth/passkey/options', {
      mediation: 'conditional',
      signal: withdrawn,
    });
  } catch (error) {
    // Chromium says it can offer passkeys and then refuses the offer where no authenticator keeps
    // them (Linux without a security key): the page offers none, as nobody asked for one.
    if (error instanceof DOMException && error.name === 'NotSupportedError') return null;
    throw error;
  }
  return signedInBy<T>(answer);
}

async function signedInBy<T>(answer: PublicKeyCredential): Promise<T> {
  try {
    return await postJson<T>('/api/auth/passkey', { credential: answer.toJSON() });
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.code === 'unknown_passkey' &&
      'signalUnknownCredential' in PublicKeyCredential
    ) {
      void PublicKeyCredential.signalUnknownCredential({
        rpId: location.hostname,
        credentialId: answer.id,
      });
    }
    throw error;
  }
}

/** The second factor of a sign-in with a password, by a passkey of the user's. */
export async function passkeySecond<T>(): Promise<T> {
  const answer = await answered('/api/auth/second/options');
  return postJson<T>('/api/auth/second', { credential: answer.toJSON() });
}

export async function approveSeat(path: string): Promise<void> {
  const answer = await answered(`${path}/options`);
  await postJson(path, { credential: answer.toJSON() });
}

export async function passkeyConfirm(): Promise<void> {
  const answer = await answered('/api/auth/confirm/options');
  await postJson('/api/auth/confirm', { credential: answer.toJSON() });
}

export async function makePasskey(name: string): Promise<Passkey> {
  const options = await postJson<PublicKeyCredentialCreationOptionsJSON>('/api/passkeys/options');
  const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON(options);
  // Security keys and Windows Hello give a passkey PRF only when it is made; the vault unlocks
  // with it later.
  publicKey.extensions = { ...publicKey.extensions, prf: {} };
  const made = (await navigator.credentials.create({ publicKey })) as PublicKeyCredential;
  return postJson<Passkey>('/api/passkeys', { name, credential: made.toJSON() });
}
