import { History } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { ConfirmDialog } from '../dialogs';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { MachineError, snapshotPath, useFiles, useMachineWrite } from './api';
import type { SnapshotFile } from './contract';
import { Failure, table } from './parts';
import { useFormats } from './words';
import { CopySnapshot } from './Snapshots';
import { BackLink, Button, IconButton, LinkButton, Wide } from '../controls';

const join = (folder: string, name: string) => `${folder.replace(/\/$/, '')}/${name}`;

export function SnapshotFiles() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { name = '', snapshot = '' } = useParams();
  const [copying, setCopying] = useState(false);
  return (
    <>
      <FileBrowser
        back={name}
        heading={`${t('machine.files')} · ${snapshot}`}
        into={name}
        files={(path) => `${snapshotPath(name, snapshot)}/files?${new URLSearchParams({ path })}`}
        restore={`${snapshotPath(name, snapshot)}/files/restore`}
        action={<Button onClick={() => setCopying(true)}>{t('machine.snapshot.copy')}</Button>}
      />
      {copying && (
        <CopySnapshot
          guest={name}
          snapshot={snapshot}
          onClose={() => setCopying(false)}
          copied={(copy) => navigate(`../../../${encodeURIComponent(copy)}`, { relative: 'path' })}
        />
      )}
    </>
  );
}

/** A directory of a snapshot or a copy, read at `files(path)`, whose files and directories come
 * back into `into` through `restore`. */
export function FileBrowser({
  back,
  heading,
  into,
  files: at,
  restore: restorePath,
  action,
}: {
  back: string;
  heading: string;
  into: string;
  files: (path: string) => string;
  restore: string;
  action?: ReactNode;
}) {
  const { t } = useI18n();
  const format = useFormats();
  const [search, setSearch] = useSearchParams();
  const path = search.get('path') || '/';
  const files = useFiles(at(path));
  const [asked, setAsked] = useState<string | null>(null);
  const restore = useMachineWrite((api, restored: string) =>
    api.send<{ path: string; previous?: string }>('POST', restorePath, { path: restored }),
  );
  const open = (next: string) => setSearch(next === '/' ? {} : { path: next });
  const steps = path.split('/').filter(Boolean);
  const virtual = files.error instanceof MachineError && files.error.status === 409;
  const foreign = files.error instanceof MachineError && files.error.status === 403;
  const sorted = [...(files.data ?? [])].sort(
    (a, b) => Number(b.type === 'dir') - Number(a.type === 'dir') || a.name.localeCompare(b.name),
  );

  return (
    <div className="flex flex-col gap-6">
      <BackLink to="../.." relative="path">
        {back}
      </BackLink>
      <Headed heading={heading} action={action}>
        <nav
          aria-label={t('machine.files.path')}
          className="flex flex-wrap items-center gap-1 font-mono text-sm"
        >
          <LinkButton onClick={() => open('/')}>/</LinkButton>
          {steps.map((step, index) => (
            <span key={index} className="flex items-center gap-1">
              <LinkButton onClick={() => open(`/${steps.slice(0, index + 1).join('/')}`)}>
                {step}
              </LinkButton>
              {index < steps.length - 1 && <span className="text-muted">/</span>}
            </span>
          ))}
        </nav>
        {restore.data && (
          <p role="status" className="text-sm">
            {t('machine.files.restored').replace('{path}', restore.data.path)}
            {restore.data.previous &&
              ` ${t('machine.files.previous').replace('{previous}', restore.data.previous)}`}
          </p>
        )}
        {restore.isPending && (
          <p role="status" className="text-sm text-muted">
            {t('machine.files.restoring')}
          </p>
        )}
        <Failure error={restore.error} />
        {virtual ? (
          <p className="text-sm">{t('machine.files.virtual')}</p>
        ) : foreign ? (
          <p className="text-sm">{t('machine.guest.foreignFiles')}</p>
        ) : files.error ? (
          <Failure error={files.error} />
        ) : !files.data ? (
          <p className="text-sm text-muted">{t('machine.files.preparing')}</p>
        ) : sorted.length === 0 ? (
          <p className="text-sm text-muted">{t('machine.files.empty')}</p>
        ) : (
          <Wide>
            <table className={table}>
              <thead>
                <tr>
                  <th>{t('machine.files.name')}</th>
                  <th>{t('machine.size')}</th>
                  <th>{t('machine.files.mode')}</th>
                  <th>{t('machine.files.owner')}</th>
                  <th>{t('machine.files.modified')}</th>
                  <th>
                    <span className="sr-only">{t('machine.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((file) => (
                  <FileRow
                    key={file.name}
                    file={file}
                    format={format}
                    open={() => open(join(path, file.name))}
                    restore={() => setAsked(join(path, file.name))}
                    busy={restore.isPending}
                  />
                ))}
              </tbody>
            </table>
          </Wide>
        )}
      </Headed>
      {asked && (
        <ConfirmDialog
          heading={t('machine.files.restoreHeading')}
          confirmLabel={t('machine.files.restore')}
          onConfirm={() => restore.mutate(asked)}
          onClose={() => setAsked(null)}
        >
          {t('machine.files.restoreText').replace('{path}', asked).replace('{guest}', into)}
        </ConfirmDialog>
      )}
    </div>
  );
}

function FileRow({
  file,
  format,
  open,
  restore,
  busy,
}: {
  file: SnapshotFile;
  format: ReturnType<typeof useFormats>;
  open: () => void;
  restore: () => void;
  busy: boolean;
}) {
  const { t } = useI18n();
  return (
    <tr>
      <td className="font-mono text-xs">
        {file.type === 'dir' ? <LinkButton onClick={open}>{file.name}/</LinkButton> : file.name}
        {file.type === 'link' && <span className="text-muted"> → {file.target}</span>}
      </td>
      <td className="tabular-nums">{file.type === 'file' ? format.file(file.size) : '—'}</td>
      <td className="font-mono text-xs">{file.mode}</td>
      <td className="tabular-nums">
        {file.uid}:{file.gid}
      </td>
      <td>{format.date(file.modified_at)}</td>
      <td className="text-right">
        <IconButton label={t('machine.files.restore')} disabled={busy} onClick={restore}>
          <History size={16} aria-hidden />
        </IconButton>
      </td>
    </tr>
  );
}
