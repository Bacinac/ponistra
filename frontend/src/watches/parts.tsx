import { Pause, Pencil, Play, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { ConfirmDialog } from '../dialogs';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { StateDot } from '../machines/Line';
import { table } from '../machines/parts';
import { ActionsMenu, MenuItem, MenuSeparator } from '../menu';
import { CopyButton } from '../vault/parts';
import {
  dotOf,
  lasting,
  useChanged,
  useRemoved,
  useSaid,
  useStateWords,
  watchError,
  type Opened,
  type Outage,
  type Watch,
} from './data';

/** The name of an opened watch, how it stands and what can be done with it. */
export function WatchHead({
  watch,
  back,
  onEdit,
}: {
  watch: Opened;
  /** Where its removal leads. */
  back: string;
  onEdit: () => void;
}) {
  const { t, formatDate } = useI18n();
  const words = useStateWords();
  const navigate = useNavigate();
  const changed = useChanged();
  const removed = useRemoved();
  const [removing, setRemoving] = useState(false);
  const failure = changed.error ?? removed.error;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <StateDot state={dotOf(watch)} />
        <h1 className="text-lg font-semibold">{watch.name}</h1>
        <span className={`text-sm ${watch.state === 'down' ? 'text-danger' : 'text-muted'}`}>
          {words(watch)}
          {watch.since && ` · ${t('watches.since')} ${formatDate(watch.since)}`}
        </span>
        <span className="ml-auto">
          <ActionsMenu>
            <MenuItem icon={Pencil} label={t('watches.edit')} onSelect={onEdit} />
            <MenuItem
              icon={watch.paused ? Play : Pause}
              label={t(watch.paused ? 'docker.unpause' : 'docker.pause')}
              onSelect={() => changed.mutate({ id: watch.id, paused: !watch.paused })}
            />
            <MenuSeparator />
            <MenuItem
              icon={Trash2}
              label={t('watches.remove')}
              onSelect={() => setRemoving(true)}
            />
          </ActionsMenu>
        </span>
      </div>
      {failure && (
        <p role="alert" className="text-sm text-danger">
          {watchError(failure, t)}
        </p>
      )}
      {removing && (
        <RemoveWatches
          watches={[watch]}
          onClose={() => setRemoving(false)}
          onConfirm={() => removed.mutate([watch.id], { onSuccess: () => void navigate(back) })}
        />
      )}
    </div>
  );
}

export function RemoveWatches({
  watches,
  onConfirm,
  onClose,
}: {
  watches: Watch[];
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <ConfirmDialog
      heading={t('watches.removeTitle')}
      confirmLabel={t('watches.remove')}
      onConfirm={onConfirm}
      onClose={onClose}
    >
      <strong>{watches.map((each) => each.name).join(', ')}</strong> {t('watches.removeWarning')}
    </ConfirmDialog>
  );
}

/** A secret address or a command, to be copied whole. */
export function Copied({ label, text }: { label: string; text: string }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-1 text-sm">
      <span className="text-muted">{label}</span>
      <div className="flex items-center gap-2 rounded border border-line px-3 py-1.5">
        <code className="min-w-0 flex-1 font-mono text-xs break-all select-all">{text}</code>
        <CopyButton text={text} label={`${t('watches.copy')}: ${label}`} />
      </div>
    </div>
  );
}

export function Outages({ outages }: { outages: Outage[] }) {
  const { t, formatDate } = useI18n();
  const said = useSaid();
  return (
    <Headed heading={t('watches.outages')}>
      {outages.length === 0 ? (
        <p className="text-sm text-muted">{t('watches.outages.none')}</p>
      ) : (
        <table className={table}>
          <thead>
            <tr>
              <th>{t('watches.outage.began')}</th>
              <th>{t('watches.outage.lasted')}</th>
              <th>{t('watches.outage.error')}</th>
            </tr>
          </thead>
          <tbody>
            {outages.map((each) => (
              <tr key={each.id}>
                <td className="whitespace-nowrap">{formatDate(each.began_at)}</td>
                <td className="whitespace-nowrap">
                  {each.ended_at ? (
                    lasting((Date.parse(each.ended_at) - Date.parse(each.began_at)) / 1000)
                  ) : (
                    <span className="text-danger">{t('watches.outage.lasts')}</span>
                  )}
                </td>
                <td className="break-words">{said(each.error, each.detail)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Headed>
  );
}
