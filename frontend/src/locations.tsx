import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Share2, Trash2 } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { AddGrant } from './access';
import { ApiError, deleteJson, getJson, patchJson, postJson, upload } from './api';
import { GUESTS } from './filesGuests';
import type { Opened, Written } from './codeEditor';
import { ConfirmDialog, Modal } from './dialogs';
import { segment, type FileSource, type FileStat, type Listed } from './files';
import { Loading } from './frame';
import { inline, inlineField } from './headed';
import { useI18n } from './i18n';
import { runJob } from './jobs';
import {
  asked,
  filesHref,
  LOCATIONS,
  sourceKey,
  useLocations,
  type Auth,
  type Kind,
  type Location,
} from './locationsData';
import { RemoveButton } from './mailParts';
import { ContextMenuArea, MenuItem, MenuSeparator } from './menu';
import { Badge, granteeName } from './people';
import { ContainersAside } from './containers/aside';
import { button, field, primaryButton } from './styles';
import { errorMessage, type Grantee, type Role } from './tree';
import { PublicKey } from './vault/parts';

interface Grant {
  id: number;
  role: Role;
  grantee: Grantee;
}

const ROLES: Role[] = ['read', 'edit', 'own'];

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

function useLocationChange<V>(mutationFn: (variables: V) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: LOCATIONS }),
        queryClient.invalidateQueries({ queryKey: GUESTS }),
      ]),
  });
}

function SharingDialog({ location, onClose }: { location: Location; onClose: () => void }) {
  const { t } = useI18n();
  const path = `/api/locations/${location.id}/grants`;
  const queryClient = useQueryClient();
  const key = [...LOCATIONS, 'grants', location.id];
  const grants = useQuery({
    queryKey: key,
    queryFn: () => getJson<{ grants: Grant[] }>(path),
    select: (data) => data.grants,
  });
  const told = () => queryClient.invalidateQueries({ queryKey: key });
  const give = useMutation({
    mutationFn: (grant: { kind: Grantee['kind']; id: number | null; role: Role }) =>
      postJson(path, grant),
    onSuccess: told,
  });
  const take = useMutation({
    mutationFn: (id: number) => deleteJson(`${path}/${id}`),
    onSuccess: told,
  });
  const failure = grants.error ?? give.error ?? take.error;
  return (
    <Modal heading={`${t('access.share')} ${location.name}`} onClose={onClose}>
      <AddGrant onAdd={(grantee, role) => give.mutate({ ...grantee, role })} />
      {failure && <p className="text-sm text-danger">{errorMessage(failure, t)}</p>}
      {grants.isPending ? (
        <Loading />
      ) : (
        <ul aria-label={t('access.title')} className="flex flex-col gap-2">
          {grants.data?.map((grant) => (
            <li key={grant.id} className="flex items-center gap-2">
              <Badge grantee={grant.grantee} />
              <span className="min-w-0 flex-1 truncate text-sm">
                {granteeName(grant.grantee, t)}
              </span>
              <select
                value={grant.role}
                aria-label={t('access.role')}
                disabled={give.isPending}
                onChange={(event) =>
                  give.mutate({
                    kind: grant.grantee.kind,
                    id: grant.grantee.id,
                    role: event.target.value as Role,
                  })
                }
                className="rounded border border-line bg-surface px-1 py-1 text-sm"
              >
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    {t(`access.role.${role}`)}
                  </option>
                ))}
              </select>
              <RemoveButton
                label={`${t('access.remove')} ${granteeName(grant.grantee, t)}`}
                disabled={take.isPending}
                onClick={() => take.mutate(grant.id)}
              />
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-end">
        <button type="button" onClick={onClose} className={button}>
          {t('frame.close')}
        </button>
      </div>
    </Modal>
  );
}

/** The fields of a location being added or changed; its password is sent only when typed. */
/** What a device offered in Files sets of a new location: only the account there is asked. */
export interface Preset {
  kind: Kind;
  host: string;
  name: string;
}

/** Where a location refused for lying on a machine the user manages leads instead (DT16). */
function machineHref(error: Error | null): string | null {
  if (!(error instanceof ApiError) || error.code !== 'location_on_machine' || !error.detail)
    return null;
  const machine = error.detail.match(/^computers:(.+)$/);
  return machine ? `/computers/${machine[1]}` : filesHref(error.detail);
}

function LocationForm({
  location,
  preset,
  onDone,
  onClose,
}: {
  location: Location | null;
  preset?: Preset;
  onDone: (saved: Location) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [kind, setKind] = useState<Kind>(location?.kind ?? preset?.kind ?? 'smb');
  const [name, setName] = useState(location?.name ?? preset?.name ?? '');
  const [address, setAddress] = useState(
    location?.kind === 'smb' ? location.address : preset ? `\\\\${preset.host}\\` : '',
  );
  const [host, setHost] = useState(location?.host ?? preset?.host ?? '');
  const [port, setPort] = useState(String(location?.port ?? ''));
  const [path, setPath] = useState(location?.path ?? '');
  const [username, setUsername] = useState(location?.username ?? '');
  const [auth, setAuth] = useState<Auth>(location?.auth ?? 'password');
  const [password, setPassword] = useState('');
  const [jump, setJump] = useState(location?.jump ?? '');
  const was = location?.tunnel?.id ?? null;
  const [tunnel, setTunnel] = useState<number | null>(was);
  const tunnels = useLocations().data?.tunnels ?? [];
  const save = useLocationChange(() => {
    const shared = {
      name,
      username,
      ...(port ? { port: Number(port) } : {}),
      ...(password && auth === 'password' ? { password } : {}),
      ...(tunnel !== was ? { tunnel } : {}),
    };
    const given = kind === 'smb' ? { ...shared, address } : { ...shared, host, path, auth, jump };
    return location
      ? patchJson<Location>(`/api/locations/${location.id}`, given)
      : postJson<Location>('/api/locations', { kind, ...given });
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate(undefined, { onSuccess: (saved) => onDone(saved as Location) });
  };
  const unchanged =
    location !== null &&
    name === location.name &&
    username === (location.username ?? '') &&
    port === String(location.port ?? '') &&
    !password &&
    tunnel === was &&
    (kind === 'smb'
      ? address === location.address
      : host === (location.host ?? '') &&
        path === (location.path ?? '') &&
        auth === (location.auth ?? 'password') &&
        jump === (location.jump ?? ''));
  const text = (
    label: string,
    value: string,
    set: (value: string) => void,
    props: { required?: boolean; type?: string; placeholder?: string; narrow?: boolean } = {},
  ) => (
    <label className={props.narrow ? 'flex w-24 flex-col gap-1 text-sm' : inlineField}>
      {label}
      <input
        value={value}
        onChange={(event) => set(event.target.value)}
        required={props.required}
        type={props.type ?? 'text'}
        placeholder={props.placeholder}
        autoComplete="off"
        className={field}
      />
    </label>
  );
  const elsewhere = machineHref(save.error);
  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <div className={inline}>
        {!location && !preset && (
          <label className="flex flex-col gap-1 text-sm">
            {t('explorer.kind')}
            <select
              value={kind}
              onChange={(event) => setKind(event.target.value as Kind)}
              className={field}
            >
              <option value="smb">{t('locations.kind.smb')}</option>
              <option value="sftp">{t('locations.kind.sftp')}</option>
            </select>
          </label>
        )}
        {text(t('tree.name'), name, setName, { required: true })}
        {kind === 'smb'
          ? text(t('locations.address'), address, setAddress, {
              required: true,
              placeholder: '\\\\server\\share',
            })
          : !preset && (
              <>
                {text(t('locations.host'), host, setHost, { required: true })}
                {text(t('locations.port'), port, setPort, {
                  type: 'number',
                  placeholder: '22',
                  narrow: true,
                })}
                {text(t('locations.path'), path, setPath)}
              </>
            )}
      </div>
      <div className={inline}>
        {text(t('locations.username'), username, setUsername, { required: true })}
        {kind === 'sftp' && !preset && (
          <label className="flex flex-col gap-1 text-sm">
            {t('locations.auth')}
            <select
              value={auth}
              onChange={(event) => setAuth(event.target.value as Auth)}
              className={field}
            >
              <option value="password">{t('locations.auth.password')}</option>
              <option value="key">{t('locations.auth.key')}</option>
            </select>
          </label>
        )}
        {(kind === 'smb' || auth === 'password') &&
          text(t('locations.auth.password'), password, setPassword, {
            type: 'password',
            required: !location || location.auth !== 'password',
          })}
        {kind === 'sftp' &&
          !preset &&
          text(t('locations.jump'), jump, setJump, { placeholder: 'user@host:22' })}
        {!preset && (tunnels.length > 0 || was !== null) && (
          <label className="flex flex-col gap-1 text-sm">
            {t('locations.tunnel')}
            <select
              value={tunnel ?? ''}
              onChange={(event) =>
                setTunnel(event.target.value ? Number(event.target.value) : null)
              }
              className={field}
            >
              <option value="">{t('locations.tunnelNone')}</option>
              {location?.tunnel && !tunnels.some((each) => each.id === was) && (
                <option value={location.tunnel.id}>{location.tunnel.name}</option>
              )}
              {tunnels.map((each) => (
                <option key={each.id} value={each.id}>
                  {each.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="submit" disabled={save.isPending || unchanged} className={primaryButton}>
          {t('tree.save')}
        </button>
        <button type="button" onClick={onClose} className={button}>
          {t('tree.cancel')}
        </button>
      </div>
      {save.error && (
        <p role="alert" className="text-sm text-danger">
          {errorMessage(save.error, t)}
          {elsewhere && (
            <Link to={elsewhere} onClick={onClose} className="ml-2 underline">
              {t('locations.openMachine')}
            </Link>
          )}
        </p>
      )}
    </form>
  );
}

/** A new location in a dialog: one by hand, or on a device of a site's network Files offers,
 * which asks only for the account there. */
export function AddLocation({ preset, onClose }: { preset?: Preset; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Modal
      heading={preset ? `${t('locations.add')} ${preset.name}` : t('locations.add')}
      onClose={onClose}
    >
      <LocationForm location={null} preset={preset} onDone={onClose} onClose={onClose} />
    </Modal>
  );
}

type Open = 'edit' | 'share' | 'remove';

/** A location's row in Files with its menu on a press, for its owner: change it, share it as a
 * folder is, or remove it. */
export function LocationMenu({ location, children }: { location: Location; children: ReactNode }) {
  const { t } = useI18n();
  const [open, setOpen] = useState<Open | null>(null);
  const remove = useLocationChange((id: string) => deleteJson(`/api/locations/${id}`));
  const close = () => setOpen(null);
  if (location.role !== 'own') return children;
  return (
    <>
      <ContextMenuArea
        items={
          <>
            <MenuItem icon={Pencil} label={t('locations.edit')} onSelect={() => setOpen('edit')} />
            <MenuItem icon={Share2} label={t('access.share')} onSelect={() => setOpen('share')} />
            <MenuSeparator />
            <MenuItem
              icon={Trash2}
              label={t('locations.remove')}
              onSelect={() => setOpen('remove')}
            />
          </>
        }
      >
        {children}
      </ContextMenuArea>
      {open === 'edit' && (
        <Modal heading={location.name} onClose={close}>
          <div className="flex flex-col gap-3">
            {location.auth === 'key' && <PublicKey value={location.public_key!} />}
            <LocationForm location={location} onDone={close} onClose={close} />
          </div>
        </Modal>
      )}
      {open === 'share' && <SharingDialog location={location} onClose={close} />}
      {open === 'remove' && (
        <ConfirmDialog
          heading={`${t('locations.remove')} ${location.name}`}
          confirmLabel={t('locations.remove')}
          onConfirm={() => remove.mutate(location.id)}
          onClose={close}
        >
          {t('locations.removeBody')}
        </ConfirmDialog>
      )}
      {remove.error && (
        <Modal heading={location.name} onClose={() => remove.reset()}>
          <p className="text-sm text-danger">{errorMessage(remove.error, t)}</p>
        </Modal>
      )}
    </>
  );
}
