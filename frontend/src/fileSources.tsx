import { getJson, postJson, upload } from './api';
import type { Opened, Written } from './codeEditor';
import { ContainersAside } from './containers/aside';
import { type FileSource, type FileStat, type Listed } from './files';
import { segment } from './filesData';
import { runJob } from './jobs';
import { asked, sourceKey, type Location } from './locationsData';

const nameOf = (path: string) => path.split('/').pop() ?? path;

/** Files of a server as the backend reaches them below one address: a location of the network,
 * or a guest of a machine the user manages. */
export function servedSource(
  key: string,
  name: string,
  at: string,
  { writable, unix }: { writable: boolean; unix: boolean },
): FileSource {
  return {
    key,
    name,
    writable,
    list: (path) => getJson<Listed>(`${at}/files?${asked(path)}`),
    rawHref: (path, download) => `${at}/raw?${asked(path, download ? { download: '1' } : {})}`,
    pictureHref: (path) => `${at}/picture?${asked(path)}`,
    heldBase: (path) => `${at}/held/${segment(path)}`,
    zipHref: (paths) =>
      `${at}/zip?${new URLSearchParams(paths.map((path) => ['path', path])).toString()}`,
    read: (path) => getJson<Opened>(`${at}/text?${asked(path)}`),
    write: (path, text, hash) => postJson<Written>(`${at}/text`, { path, text, hash }),
    folder: (path, name) => postJson(`${at}/folder`, { path, name }),
    rename: (path, to) => postJson(`${at}/rename`, { path, to }),
    remove: (paths) => postJson(`${at}/remove`, { paths }),
    put: async (path, name, file) =>
      postJson(`${at}/put`, { path, name, blob: (await upload(file)).sha256 }),
    stat: (path) => getJson<FileStat>(`${at}/stat?${asked(path)}`),
    ...(writable && unix
      ? {
          mode: (path: string, mode: number) => postJson<FileStat>(`${at}/mode`, { path, mode }),
          owner: (path: string, uid: number, gid: number) =>
            postJson<FileStat>(`${at}/owner`, { path, uid, gid }),
        }
      : {}),
    search: (path, query) => getJson(`${at}/search?${asked(path, { q: query })}`),
    folderSize: (path) => getJson(`${at}/size?${asked(path)}`),
    checksum: (path, algorithm) =>
      runJob('checksum', { source: key, path, algorithm }, nameOf(path)),
  };
}

/** A location on the network as a file browser reads and changes it. */
export function locationSource(location: Location): FileSource {
  return {
    ...servedSource(sourceKey(location.id), location.name, `/api/locations/${location.id}`, {
      writable: location.role !== 'read',
      unix: location.kind !== 'smb',
    }),
    aside: (path, listedAt) => (
      <ContainersAside host={location.id} path={path} listedAt={listedAt} />
    ),
  };
}
