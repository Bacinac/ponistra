import { useQuery, type QueryClient } from '@tanstack/react-query';
import { getJson, postBytes } from './api';
import type { Opened } from './mail';
import { met, smimeKey, useMailKeys, type KnownKey } from './mailKeys';
import { fromBase64, type Bytes } from './vault/crypto';
import type { MailKey } from './vault/secret';

/** One seal of a message as the server finds it (`sealing.Layer`), its bytes in base64. */
interface Layer {
  kind: 'smime' | 'pgp';
  how: 'signed' | 'encrypted';
  inline: boolean;
  content: string | null;
  signature: string | null;
  data: string | null;
}

export interface OpenedFile {
  part: string;
  name: string;
  type: string;
  data: string;
}

interface Shown {
  html: string | null;
  text: string | null;
  remote: boolean;
  files: OpenedFile[];
}

export type Status = 'valid' | 'changed' | 'mismatch' | 'expired' | 'invalid' | 'unknown';

export interface Signed {
  status: Status;
  /** Who signed, by the address the key names. */
  address: string | null;
  /** The key that signed, kept for the sender's address once the user accepts it. */
  key: Parameters<typeof met> | null;
}

/** What the browser read of a sealed message: whether it was encrypted, who signed it, and the
    message itself where the server could not show it. */
interface Unsealed {
  encrypted: boolean;
  signed: Signed | null;
  shown: Shown | null;
}

const DEEPEST = 4;

function bytesOf(given: string | null): Bytes {
  return fromBase64(given ?? '');
}

/** The key an Autocrypt header carries for the address it names. */
function autocrypted(header: string | null, sender: string): Bytes | null {
  if (!header) return null;
  const fields = new Map(
    header.split(';').map((field) => {
      const at = field.indexOf('=');
      return [field.slice(0, at).trim().toLowerCase(), field.slice(at + 1).trim()] as const;
    }),
  );
  if (fields.get('addr')?.toLowerCase() !== sender) return null;
  const data = fields.get('keydata')?.replace(/\s+/g, '');
  try {
    return data ? fromBase64(data) : null;
  } catch {
    return null;
  }
}

async function openedWithAny<T>(
  keys: MailKey[],
  open: (key: MailKey) => Promise<T>,
  notForMe: string,
): Promise<T> {
  let failure: unknown = null;
  for (const key of keys) {
    try {
      return await open(key);
    } catch (error) {
      if (!(error instanceof Error) || error.message !== notForMe) failure ??= error;
    }
  }
  throw failure ?? new Error(notForMe);
}

/** A signer judged by the keys already known for the sender (trust on first use): the first key
    seen for an address is kept, a different one later is told. */
async function judged(
  kind: 'smime' | 'pgp',
  sender: string,
  known: KnownKey[],
  signer: { fingerprint: string; addresses: string[]; data: Bytes; expires: string | null },
): Promise<Signed> {
  const key: Signed['key'] = [kind, sender, signer.fingerprint, signer.data, signer.expires];
  const address = signer.addresses.includes(sender) ? sender : (signer.addresses[0] ?? null);
  if (address !== sender) return { status: 'mismatch', address, key: null };
  const held = known.filter((each) => each.kind === kind && each.address === sender);
  const fingerprint = signer.fingerprint.toLowerCase();
  if (held.length > 0 && !held.some((each) => each.fingerprint === fingerprint)) {
    return { status: 'changed', address, key };
  }
  await met(...key);
  return { status: 'valid', address, key: null };
}

async function smimeSigned(
  signature: Bytes,
  content: Bytes | null,
  sender: string,
  known: KnownKey[],
): Promise<{ signed: Signed; content: Bytes }> {
  const smime = await import('./mailSmime');
  const checked = await smime.checked(signature, content);
  if (!checked.valid || !checked.signer) {
    return { signed: { status: 'invalid', address: null, key: null }, content: checked.content };
  }
  const certified = await smime.described(checked.signer);
  const when = checked.signedAt ? new Date(checked.signedAt) : new Date();
  if (new Date(certified.notAfter) < when || new Date(certified.notBefore) > when) {
    return {
      signed: { status: 'expired', address: certified.addresses[0] ?? null, key: null },
      content: checked.content,
    };
  }
  const signed = await judged('smime', sender, known, {
    fingerprint: certified.fingerprint,
    addresses: certified.addresses,
    data: checked.signer,
    expires: certified.notAfter,
  });
  return { signed, content: checked.content };
}

async function pgpKeys(known: KnownKey[], sender: string, autocrypt: Bytes | null) {
  const pgp = await import('./mailPgp');
  const held = known.filter((each) => each.kind === 'pgp' && each.address === sender);
  const keys = (await Promise.all(held.map((each) => pgp.publicKeys(bytesOf(each.data))))).flat();
  const offered = autocrypt ? await pgp.publicKeys(autocrypt).catch(() => []) : [];
  return [...keys, ...offered];
}

async function pgpSigned(
  checked: { valid: boolean; signer: string | null },
  sender: string,
  known: KnownKey[],
  autocrypt: Bytes | null,
): Promise<Signed> {
  if (!checked.signer) return { status: 'unknown', address: null, key: null };
  if (!checked.valid) return { status: 'invalid', address: null, key: null };
  const pgp = await import('./mailPgp');
  const keys = await pgpKeys(known, sender, autocrypt);
  const key = keys.find((each) => each.getFingerprint() === checked.signer)!;
  const described = await pgp.described(key);
  return judged('pgp', sender, known, {
    fingerprint: described.fingerprint,
    addresses: described.addresses,
    data: described.public,
    expires: described.expires,
  });
}

async function unsealed(message: Opened, keys: MailKey[]): Promise<Unsealed> {
  const sender = (message.sender.address ?? '').toLowerCase();
  const known = sender
    ? (await getJson<{ keys: KnownKey[] }>(`/api/mail/keys?address=${encodeURIComponent(sender)}`))
        .keys
    : [];
  const autocrypt = autocrypted(message.autocrypt, sender);
  const read: Unsealed = { encrypted: false, signed: null, shown: null };
  let layer = await getJson<Layer>(`/api/mail/messages/${message.id}/sealed`);
  for (let depth = 0; depth < DEEPEST; depth++) {
    let entity: Bytes | null = null;
    if (layer.kind === 'smime') {
      const smime = await import('./mailSmime');
      if (layer.how === 'encrypted') {
        read.encrypted = true;
        entity = await openedWithAny(
          keys.filter((key) => key.format === 'smime'),
          (key) => smime.opened(bytesOf(layer.data), smimeKey(key)),
          'smime.notForMe',
        );
      } else {
        const detached = layer.content !== null;
        const found = await smimeSigned(
          bytesOf(detached ? layer.signature : layer.data),
          detached ? bytesOf(layer.content) : null,
          sender,
          known,
        );
        read.signed = found.signed;
        if (read.encrypted || !detached) entity = found.content;
      }
    } else {
      const pgp = await import('./mailPgp');
      const verifying = await pgpKeys(known, sender, autocrypt);
      if (layer.how === 'encrypted') {
        read.encrypted = true;
        const found = await openedWithAny(
          keys.filter((key) => key.format === 'pgp'),
          (key) => pgp.opened(bytesOf(layer.data), key.private, verifying),
          'pgp.notForMe',
        );
        if (found.checked) read.signed = await pgpSigned(found.checked, sender, known, autocrypt);
        if (layer.inline) {
          const text = new TextDecoder().decode(found.data);
          read.shown = { html: null, text, remote: false, files: [] };
          break;
        }
        entity = found.data;
      } else if (layer.inline) {
        const found = await pgp.checkedText(bytesOf(layer.data), verifying);
        read.signed = await pgpSigned(found.checked, sender, known, autocrypt);
        read.shown = { html: null, text: found.text, remote: false, files: [] };
        break;
      } else {
        const content = bytesOf(layer.content);
        const checked = await pgp.checked(content, bytesOf(layer.signature), verifying);
        read.signed = await pgpSigned(checked, sender, known, autocrypt);
        if (read.encrypted) entity = content;
      }
    }
    if (!entity) break;
    const answer = await postBytes<Partial<Shown> & { layer?: Layer }>(
      `/api/mail/messages/${message.id}/unsealed`,
      new Blob([entity], { type: 'application/octet-stream' }),
    );
    if (!answer.layer) {
      read.shown = answer as Shown;
      break;
    }
    layer = answer.layer;
  }
  return read;
}

/** The text of what was opened, as a reply quotes it. */
function openedText(shown: Shown): string {
  if (shown.html === null) return shown.text ?? '';
  return new DOMParser().parseFromString(shown.html, 'text/html').body.innerText ?? '';
}

/** The message as a reply quotes it or a forward carries it: what the browser opened of it, where
    it is encrypted and was opened here. */
export function withUnsealed(queryClient: QueryClient, message: Opened): Opened {
  if (message.sealed !== 'encrypted') return message;
  const found = queryClient
    .getQueriesData<Unsealed>({ queryKey: ['mail', 'message', message.id, 'unsealed'] })
    .map(([, data]) => data?.shown)
    .find(Boolean);
  if (!found) return message;
  return {
    ...message,
    html: found.html,
    text: found.text,
    unsealed: { text: openedText(found), files: found.files },
  };
}

export function useUnsealed(message: Opened) {
  const { unlocked, keys, pending } = useMailKeys();
  const encrypted = message.sealed === 'encrypted';
  return useQuery({
    queryKey: [
      'mail',
      'message',
      message.id,
      'unsealed',
      encrypted ? keys.map((key) => key.fingerprint) : null,
    ],
    queryFn: () => unsealed(message, keys),
    enabled: message.sealed !== '' && (!encrypted || (unlocked && !pending && keys.length > 0)),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
}
