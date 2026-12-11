import { Pause, Play, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ChoiceList, useChoice, type RowAction } from '../choice';
import { Loading } from '../frame';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { StateDot } from '../machines/Line';
import { Fact, Facts } from '../machines/parts';
import { button } from '../styles';
import {
  dotOf,
  lasting,
  useChanged,
  useRemoved,
  useStateWords,
  useWatch,
  useWatches,
  watchError,
  type Address,
  type Job,
  type Opened,
  type Tunnel,
} from './data';
import { WatchDialog } from './form';
import { Copied, Outages, RemoveWatches, WatchHead } from './parts';

type Listed = Address | Tunnel | Job;

const KINDS = ['address', 'tunnel', 'job'] as const;
const GROUPS = {
  address: 'watches.addresses',
  tunnel: 'watches.tunnels',
  job: 'watches.jobs',
} as const;

/** The addresses and tunnels Ponistra asks and the jobs that report to it, those down first. */
export function WatchList() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const words = useStateWords();
  const watches = useWatches();
  const changed = useChanged();
  const removed = useRemoved();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Listed[] | null>(null);
  const listed = KINDS.flatMap((kind) =>
    (watches.data?.watches ?? [])
      .filter((each): each is Listed => each.kind === kind)
      .sort((a, b) => Number(dotOf(b) === 'bad') - Number(dotOf(a) === 'bad')),
  );
  const groupName = (kind: string) => t(GROUPS[kind as keyof typeof GROUPS]);
  const choice = useChoice(listed.map((each) => each.id));
  const failure = watches.error ?? changed.error ?? removed.error;
  const actionsOf = (on: Listed[]): RowAction[] => {
    const resume = on.every((each) => each.paused);
    return [
      {
        icon: resume ? Play : Pause,
        label: t(resume ? 'docker.unpause' : 'docker.pause'),
        disabled: changed.isPending,
        onSelect: () => on.forEach((each) => changed.mutate({ id: each.id, paused: !resume })),
      },
      { icon: Trash2, label: t('watches.remove'), onSelect: () => setRemoving(on) },
    ];
  };
  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <Headed
        heading={t('watches.title')}
        action={
          <button type="button" className={button} onClick={() => setAdding(true)}>
            <Plus size={16} aria-hidden />
            <span className="sr-only sm:not-sr-only">{t('watches.new')}</span>
          </button>
        }
      >
        {failure && (
          <p role="alert" className="text-sm text-danger">
            {watchError(failure, t)}
          </p>
        )}
        {watches.isPending && <Loading />}
        {watches.data && listed.length === 0 && (
          <p className="text-sm text-muted">{t('watches.none')}</p>
        )}
        {listed.length > 0 && (
          <ChoiceList
            items={listed}
            idOf={(watch) => watch.id}
            choice={choice}
            label={t('watches.title')}
            groupOf={(watch) => watch.kind}
            groupLabel={groupName}
            heading={(kind) => (
              <h3 className="px-2 pb-1 text-xs font-semibold text-muted uppercase">
                {groupName(kind)}
              </h3>
            )}
            rowClass="rounded"
            actions={actionsOf}
            onRemove={setRemoving}
          >
            {(watch, { opener }) => (
              <Link
                {...opener}
                to={`/computers/watches/${watch.id}`}
                className="flex min-w-0 flex-1 items-center gap-3 rounded px-2 py-1.5 text-sm hover:bg-hover"
              >
                <StateDot state={dotOf(watch)} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate">{watch.name}</span>
                  <span className="truncate text-xs text-muted">
                    {watch.kind === 'job'
                      ? `${t('watches.silent')} ${lasting(watch.silence)}`
                      : watch.target}
                  </span>
                </span>
                <span
                  className={`max-w-[50%] truncate ${dotOf(watch) === 'bad' ? 'text-danger' : 'text-muted'}`}
                >
                  {words(watch)}
                </span>
              </Link>
            )}
          </ChoiceList>
        )}
      </Headed>
      {adding && (
        <WatchDialog
          onDone={(made) => void navigate(`/computers/watches/${made.id}`)}
          onClose={() => setAdding(false)}
        />
      )}
      {removing && (
        <RemoveWatches
          watches={removing}
          onClose={() => setRemoving(null)}
          onConfirm={() =>
            removed.mutate(
              removing.map((each) => each.id),
              { onSuccess: () => choice.choose([]) },
            )
          }
        />
      )}
    </div>
  );
}

export function WatchView() {
  const { t } = useI18n();
  const { id } = useParams();
  const watch = useWatch(id!);
  if (watch.error) {
    return (
      <p role="alert" className="text-sm text-danger">
        {watchError(watch.error, t)}
      </p>
    );
  }
  if (!watch.data) return <Loading />;
  return watch.data.kind === 'server' ? null : <Shown watch={watch.data as Opened<Listed>} />;
}

function Shown({ watch }: { watch: Opened<Listed> }) {
  const { t, formatDate } = useI18n();
  const [editing, setEditing] = useState(false);
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <WatchHead watch={watch} back="/computers/alarms" onEdit={() => setEditing(true)} />
      {watch.kind === 'address' ? (
        <Facts>
          <Fact label="watches.target">{watch.target}</Fact>
          {!watch.target.startsWith('tcp:') && (
            <Fact label="watches.status">
              {[watch.status, watch.word].filter(Boolean).join(' · ')}
            </Fact>
          )}
          <Fact label="watches.every">{watch.every}</Fact>
          <Fact label="watches.timeout">{watch.timeout}</Fact>
          <Fact label="watches.retries">{watch.retries}</Fact>
          {watch.slow > 0 && <Fact label="watches.slow">{watch.slow}</Fact>}
          {watch.took !== null && <Fact label="watches.took">{watch.took}</Fact>}
          {watch.usual !== null && <Fact label="watches.usual">{watch.usual}</Fact>}
        </Facts>
      ) : watch.kind === 'tunnel' ? (
        <Facts>
          <Fact label="watches.tunnel">{watch.target}</Fact>
          <Fact label="watches.every">{watch.every}</Fact>
          <Fact label="watches.retries">{watch.retries}</Fact>
        </Facts>
      ) : (
        <>
          <Facts>
            <Fact label="watches.heard">
              {watch.heard_at ? formatDate(watch.heard_at) : t('watches.never')}
            </Fact>
            <Fact label="watches.silent">{lasting(watch.silence)}</Fact>
            {watch.state === 'up' && watch.detail && (
              <Fact label="watches.said">{watch.detail}</Fact>
            )}
          </Facts>
          {watch.address && (
            <Copied label={t('watches.address')} text={`${watch.address}?status=up&msg=OK`} />
          )}
        </>
      )}
      <Outages outages={watch.outages} />
      {editing && (
        <WatchDialog
          watch={watch}
          onDone={() => setEditing(false)}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}
