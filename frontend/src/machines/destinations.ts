import type { BackupRule } from './contract';

/** Where a machine's backups may go, each with fields of its own from which the repository restic
 * opens is made; `other` takes the repository as restic writes it. */
export const DESTINATIONS = [
  'onedrive',
  'gdrive',
  'r2',
  'b2',
  's3',
  'hetzner',
  'sftp',
  'rest',
  'disk',
  'other',
] as const;
export type Destination = (typeof DESTINATIONS)[number];

export type FieldName =
  | 'account'
  | 'jurisdiction'
  | 'endpoint'
  | 'bucket'
  | 'server'
  | 'port'
  | 'user'
  | 'address'
  | 'disk'
  | 'folder'
  | 'repository';
export type Fields = Partial<Record<FieldName, string>>;

export const FIELDS: Record<Destination, FieldName[]> = {
  onedrive: ['folder'],
  gdrive: ['folder'],
  r2: ['account', 'jurisdiction', 'bucket', 'folder'],
  b2: ['endpoint', 'bucket', 'folder'],
  s3: ['endpoint', 'bucket', 'folder'],
  hetzner: ['user', 'folder'],
  sftp: ['server', 'port', 'user', 'folder'],
  rest: ['address', 'user'],
  disk: ['disk', 'folder'],
  other: ['repository'],
};

export const isDrive = (to: Destination): to is 'onedrive' | 'gdrive' =>
  to === 'onedrive' || to === 'gdrive';
export const isS3 = (to: Destination) => to === 'r2' || to === 'b2' || to === 's3';
export const isSftp = (to: Destination) => to === 'hetzner' || to === 'sftp';

/** What an S3 destination's keys are given to restic as; a rule with other variables is `other`. */
const KEYS = ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_DEFAULT_REGION'];
const R2 = /^https:\/\/([0-9a-f]{32})\.(?:(eu|fedramp)\.)?r2\.cloudflarestorage\.com$/;
const B2 = /^https:\/\/s3\.([a-z0-9-]+)\.backblazeb2\.com$/;
const BOX = '.your-storagebox.de';

const trimmed = (folder: string) => folder.replace(/^\/+|\/+$/g, '');
const endpointOf = (given: string) =>
  (/^https?:\/\//.test(given) ? given : `https://${given}`).replace(/\/+$/, '');
const decoded = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

/** A folder starting with a slash is the server's, any other the account's own. */
function sftp(user: string, host: string, port: string, folder: string) {
  const path = folder.replace(/\/+$/, '').split('/').map(encodeURIComponent).join('/');
  if (!user || !/^(?:[^\s:/@]+|\[[^\]]+\])$/.test(host) || !/^\d*$/.test(port) || !path)
    return null;
  const at = port && port !== '22' ? `:${port}` : '';
  return `sftp://${encodeURIComponent(user)}@${host}${at}/${path}`;
}

/** The repository the fields name, null while one is missing or cannot be. `password` is a restic
 * server's, which its repository carries. */
export function composed(to: Destination, fields: Fields, password = ''): string | null {
  const of = (name: FieldName) => (fields[name] ?? '').trim();
  const folder = trimmed(of('folder'));
  const s3 = (endpoint: string) =>
    /^[^\s/]+$/.test(of('bucket'))
      ? `s3:${[endpoint, of('bucket'), folder].filter(Boolean).join('/')}`
      : null;
  switch (to) {
    case 'onedrive':
    case 'gdrive':
      return folder ? `rclone:${to}:${folder}` : null;
    case 'r2': {
      const jurisdiction = of('jurisdiction') && `.${of('jurisdiction')}`;
      const endpoint = `https://${of('account').toLowerCase()}${jurisdiction}.r2.cloudflarestorage.com`;
      return R2.test(endpoint) ? s3(endpoint) : null;
    }
    case 'b2':
      return B2.test(endpointOf(of('endpoint'))) ? s3(endpointOf(of('endpoint'))) : null;
    case 's3':
      return /^https?:\/\/[^\s/]+$/.test(endpointOf(of('endpoint')))
        ? s3(endpointOf(of('endpoint')))
        : null;
    case 'hetzner':
      return /^u\d+(?:-sub\d+)?$/.test(of('user'))
        ? sftp(of('user'), of('user') + BOX, '23', of('folder'))
        : null;
    case 'sftp':
      return sftp(of('user'), of('server'), of('port'), of('folder'));
    case 'rest': {
      const url = URL.parse(endpointOf(of('address')));
      if (!of('address') || !url || url.username) return null;
      url.username = encodeURIComponent(of('user'));
      url.password = encodeURIComponent(password);
      return `rest:${url.href.replace(/\/*$/, '/')}`;
    }
    case 'disk':
      return of('disk') ? `disk:${[of('disk'), folder].filter(Boolean).join('/')}` : null;
    case 'other':
      return of('repository') || null;
  }
}

/** The destination a rule's repository is of, with its fields as the form shows them. */
export function destinationOf({ repository, env }: BackupRule): {
  to: Destination;
  fields: Fields;
} {
  const other = { to: 'other' as const, fields: { repository } };
  const [, scheme, rest] = /^([a-z0-9]+):(.*)$/.exec(repository) ?? [];
  if (scheme === 'rclone') {
    const [, to, folder] = /^(onedrive|gdrive):(.+)$/.exec(rest) ?? [];
    return to ? { to: to as Destination, fields: { folder } } : other;
  }
  if (scheme === 's3') {
    const [, at, bucket, folder = ''] =
      /^((?:https?:\/\/)?[^/]+)\/([^/]+)(?:\/(.*))?$/.exec(rest) ?? [];
    if (!at || (env ?? []).some((each) => !KEYS.includes(each))) return other;
    const endpoint = endpointOf(at);
    const [, account, jurisdiction = ''] = R2.exec(endpoint) ?? [];
    if (account) return { to: 'r2', fields: { account, jurisdiction, bucket, folder } };
    return { to: B2.test(endpoint) ? 'b2' : 's3', fields: { endpoint, bucket, folder } };
  }
  if (scheme === 'sftp') {
    const url = /^\/\/([^@/]+)@(\[[^\]]+\]|[^:/]+)(?::(\d+))?\/(.+)$/.exec(rest);
    const plain = /^([^@:/]+)@(\[[^\]]+\]|[^:/]+):(.+)$/.exec(rest);
    if (!url && !plain) return other;
    const [user, host, port, folder] = url
      ? [decoded(url[1]), url[2], url[3] ?? '', decoded(url[4])]
      : [plain![1], plain![2], '', plain![3]];
    return host === user + BOX && port === '23'
      ? { to: 'hetzner', fields: { user, folder } }
      : { to: 'sftp', fields: { server: host, port, user, folder } };
  }
  if (scheme === 'rest') {
    const url = URL.parse(rest);
    if (!url) return other;
    const user = decoded(url.username);
    url.username = url.password = '';
    return { to: 'rest', fields: { address: url.href, user } };
  }
  if (scheme === 'disk') {
    const [disk, ...folder] = rest.split('/');
    return { to: 'disk', fields: { disk, folder: folder.join('/') } };
  }
  return other;
}

/** An S3 destination's keys as restic takes them, with the region where the endpoint tells it. */
export function keysOf(to: Destination, fields: Fields, key: string, secret: string) {
  const region =
    to === 'r2' ? 'auto' : to === 'b2' && B2.exec(endpointOf(fields.endpoint ?? ''))?.[1];
  return {
    AWS_ACCESS_KEY_ID: key,
    AWS_SECRET_ACCESS_KEY: secret,
    ...(region && { AWS_DEFAULT_REGION: region }),
  };
}
