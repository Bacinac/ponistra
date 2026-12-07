import { expect, test } from 'vitest';
import { composed, destinationOf, keysOf, type Destination, type Fields } from './destinations';

const box = 'u123456-sub1';
const account = '0123456789abcdef0123456789abcdef';
const rule = (repository: string, env: string[] | null = null) =>
  ({ repository, env }) as Parameters<typeof destinationOf>[0];

const PLACES: [string, Destination, Fields][] = [
  ['rclone:onedrive:ponistra/prd', 'onedrive', { folder: 'ponistra/prd' }],
  ['rclone:gdrive:copies', 'gdrive', { folder: 'copies' }],
  [
    `s3:https://${account}.eu.r2.cloudflarestorage.com/office/prd`,
    'r2',
    { account, jurisdiction: 'eu', bucket: 'office', folder: 'prd' },
  ],
  [
    's3:https://s3.eu-central-003.backblazeb2.com/office',
    'b2',
    { endpoint: 'https://s3.eu-central-003.backblazeb2.com', bucket: 'office', folder: '' },
  ],
  [
    's3:http://minio.lan:9000/office/a/b',
    's3',
    { endpoint: 'http://minio.lan:9000', bucket: 'office', folder: 'a/b' },
  ],
  [
    `sftp://${box}@${box}.your-storagebox.de:23/ponistra/prd`,
    'hetzner',
    { user: box, folder: 'ponistra/prd' },
  ],
  [
    'sftp://copy@nas:2222//srv/restic',
    'sftp',
    { server: 'nas', port: '2222', user: 'copy', folder: '/srv/restic' },
  ],
  [
    'rest:https://office@nas:8000/prd/',
    'rest',
    { address: 'https://nas:8000/prd/', user: 'office' },
  ],
  ['disk:1234-ABCD/prd', 'disk', { disk: '1234-ABCD', folder: 'prd' }],
  ['azure:container:/', 'other', { repository: 'azure:container:/' }],
];

test.each(PLACES)('%s is read into its fields and made of them again', (repository, to, fields) => {
  expect(destinationOf(rule(repository))).toEqual({ to, fields });
  expect(composed(to, fields)).toBe(repository);
});

test('a repository written another way opens on the same place', () => {
  expect(destinationOf(rule('sftp:backup@nas:/srv/restic'))).toEqual({
    to: 'sftp',
    fields: { server: 'nas', port: '', user: 'backup', folder: '/srv/restic' },
  });
  expect(destinationOf(rule('rest:https://office:xxxxx@nas/'))).toEqual({
    to: 'rest',
    fields: { address: 'https://nas/', user: 'office' },
  });
  expect(destinationOf(rule('s3:s3.example/bucket', ['AWS_PROFILE'])).to).toBe('other');
});

test('a field missing or impossible makes no repository', () => {
  expect(composed('onedrive', { folder: ' / ' })).toBeNull();
  expect(composed('r2', { account: 'office', bucket: 'b' })).toBeNull();
  expect(composed('b2', { endpoint: 's3.example.com', bucket: 'b' })).toBeNull();
  expect(composed('hetzner', { user: 'root', folder: 'a' })).toBeNull();
  expect(composed('sftp', { server: 'nas', user: 'a' })).toBeNull();
  expect(composed('rest', { address: 'https://u:p@nas' })).toBeNull();
  expect(composed('disk', { folder: 'a' })).toBeNull();
});

test("a restic server's password and an S3 region go where restic takes them", () => {
  expect(composed('rest', { address: 'nas:8000', user: 'office' }, 'a/b@')).toBe(
    'rest:https://office:a%2Fb%40@nas:8000/',
  );
  expect(keysOf('b2', { endpoint: 's3.eu-central-003.backblazeb2.com' }, 'k', 's')).toEqual({
    AWS_ACCESS_KEY_ID: 'k',
    AWS_SECRET_ACCESS_KEY: 's',
    AWS_DEFAULT_REGION: 'eu-central-003',
  });
});
