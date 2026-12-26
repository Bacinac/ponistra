import type { Person } from './mailData';

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const WIDTH = 22;

/** One part of an address: a title for people, then the id the page is found by. */
export const SEGMENT = '(?:[a-z0-9-]*-)?[0-9A-Za-z]{22}';

/** A UUID as an address writes it: 22 base62 digits. */
export function compact(uuid: string): string {
  let value = BigInt(`0x${uuid.replaceAll('-', '')}`);
  let digits = '';
  for (let place = 0; place < WIDTH; place++) {
    digits = DIGITS[Number(value % 62n)] + digits;
    value /= 62n;
  }
  return digits;
}

function expand(digits: string): string | null {
  let value = 0n;
  for (const digit of digits) value = value * 62n + BigInt(DIGITS.indexOf(digit));
  if (value >> 128n) return null;
  const hex = value.toString(16).padStart(32, '0');
  return [20, 16, 12, 8].reduce((uuid, at) => `${uuid.slice(0, at)}-${uuid.slice(at)}`, hex);
}

/** The id a part of an address ends in; the words before it are not read. */
export function idIn(segment: string | undefined): string | null {
  const digits = segment?.match(new RegExp(`^${SEGMENT}$`)) && segment.slice(-WIDTH);
  return digits ? expand(digits) : null;
}

export function segment(title: string, id: string): string {
  const words = title
    .toLowerCase()
    .replaceAll('đ', 'dj')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '');
  return words ? `${words}-${compact(id)}` : compact(id);
}

/** The people text written out names, by commas or semicolons outside quotes and angle brackets:
 * `Ana Kovač <ana@example.com>, "Horvat, Iva" <iva@example.com>; marko@example.com`. */
export function written(text: string): Person[] {
  const pieces: string[] = [];
  let piece = '';
  let quoted = false;
  let angled = false;
  for (const each of text) {
    if (each === '"') quoted = !quoted;
    else if (each === '<' && !quoted) angled = true;
    else if (each === '>' && !quoted) angled = false;
    if (!quoted && !angled && (each === ',' || each === ';' || each === '\n')) {
      pieces.push(piece);
      piece = '';
    } else piece += each;
  }
  pieces.push(piece);
  return pieces
    .map((each) => each.trim())
    .filter(Boolean)
    .map((each) => {
      const named = /^"?([^"<]*?)"?\s*<([^>]*)>$/.exec(each);
      return named
        ? { name: named[1].trim(), address: named[2].trim() }
        : { name: '', address: each };
    });
}

/** What a mailto link asks to write (RFC 6068): to whom, with copies, the subject and the text;
 * its `+` stays a plus, as the RFC has it, not a space as in a form. */
export function mailto(link: string) {
  const rest = link.replace(/^mailto:/i, '');
  const at = rest.indexOf('?');
  const asked = {
    to: written(decoded(at < 0 ? rest : rest.slice(0, at))),
    cc: [] as Person[],
    bcc: [] as Person[],
    subject: '',
    text: '',
  };
  for (const field of at < 0 ? [] : rest.slice(at + 1).split('&')) {
    const sign = field.indexOf('=');
    const name = decoded(sign < 0 ? field : field.slice(0, sign)).toLowerCase();
    const value = sign < 0 ? '' : decoded(field.slice(sign + 1));
    if (name === 'to' || name === 'cc' || name === 'bcc') asked[name].push(...written(value));
    else if (name === 'subject') asked.subject = value;
    else if (name === 'body') asked.text = value.replace(/\r\n?/g, '\n');
  }
  return asked;
}
