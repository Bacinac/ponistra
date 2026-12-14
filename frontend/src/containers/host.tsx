import { Eraser } from 'lucide-react';
import { useState } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router';
import { useSession } from '../auth';
import { ConfirmDialog } from '../dialogs';
import { formatSpace } from '../explorer';
import { Loading } from '../frame';
import { Folded } from '../headed';
import { useI18n } from '../i18n';
import { Load } from '../machines/Load';
import { BackLink, Tabs } from '../controls';
import { button } from '../styles';
import {
  dockerError,
  guestHost,
  isGuestHost,
  KINDS,
  pageOf,
  prune,
  removeHeld,
  useDockerChange,
  useHeld,
  usePrunable,
  useReached,
  type Held,
  type Kind,
  type Pruned,
} from './data';
import { Removal, Row, Rows } from './rows';
import { Stacks } from './stacks';

type Removing = { kind: Kind; ref: string; name: string } | null;

type Other = Exclude<Kind, 'containers'>;

/** The host's images, volumes or networks in two folds, what nothing uses first. */
function Listed({
  host,
  kind,
  onRemove,
}: {
  host: string;
  kind: Other;
  onRemove: (removing: Removing) => void;
}) {
  const { t, formatDate, formatNumber, formatAmount } = useI18n();
  const held = useHeld(host, kind);
  if (held.isPending) return <Loading />;
  if (held.isError)
    return <p className="text-sm whitespace-pre-wrap text-danger">{dockerError(held.error, t)}</p>;
  const when = (iso: string | null | undefined) => (iso ? formatDate(iso) : '');
  const size = (bytes: number) => formatSpace(bytes, formatAmount);
  const data = held.data as Partial<Held>;
  const rows = [
    ...(data.images ?? []).map((each) => ({
      ref: each.id,
      name: each.tags.join(', ') || each.id.replace('sha256:', '').slice(0, 12),
      detail: [each.size === null ? '' : size(each.size), when(each.created)],
      size: each.size ?? 0,
      used: each.used,
    })),
    ...(data.volumes ?? []).map((each) => ({
      ref: each.name,
      name: each.name,
      detail: [each.project, each.driver, when(each.created)],
      size: 0,
      used: each.used,
    })),
    ...(data.networks ?? []).map((each) => ({
      ref: each.id,
      name: each.name,
      detail: [each.project, each.driver, each.scope],
      size: 0,
      used: each.used || each.built_in,
    })),
  ];
  return [false, true].map((used) => {
    const shown = rows.filter((each) => each.used === used);
    if (shown.length === 0) return null;
    const bytes = shown.reduce((sum, each) => sum + each.size, 0);
    return (
      <Folded
        key={String(used)}
        heading={t(used ? 'docker.inUse' : 'docker.notInUse')}
        note={[formatNumber(shown.length), bytes && size(bytes)].filter(Boolean).join(' · ')}
      >
        <Rows>
          {shown.map((each) => (
            <Row key={each.ref} title={each.name} detail={each.detail.filter(Boolean).join(' · ')}>
              {!used && (
                <Removal
                  label={t('docker.remove')}
                  onSelect={() => onRemove({ kind, ref: each.ref, name: each.name })}
                />
              )}
            </Row>
          ))}
        </Rows>
      </Folded>
    );
  });
}

const PRUNES: Record<Kind, Pruned[]> = {
  containers: ['containers'],
  images: ['images', 'builder'],
  volumes: ['volumes'],
  networks: ['networks'],
};

/** A prune of each sort the tab offers, while it would remove something. */
function Prunes({
  host,
  kind,
  onPrune,
}: {
  host: string;
  kind: Kind;
  onPrune: (pruned: Pruned) => void;
}) {
  const { t } = useI18n();
  const prunable = usePrunable(host, kind).data;
  return (
    <div className="flex flex-wrap gap-2">
      {PRUNES[kind].map((each) => (
        <button
          key={each}
          type="button"
          className={button}
          disabled={!prunable?.[each]}
          onClick={() => onPrune(each)}
        >
          <Eraser size={16} aria-hidden />
          {t(`docker.prune.${each}`)}
        </button>
      ))}
    </div>
  );
}

/** The host a page's address names. */
export function useHostParam() {
  const { location, computer, guest } = useParams();
  return computer && guest ? guestHost(computer, guest) : (location ?? '');
}

/** A Docker host as a whole (D55): its load, its containers by stack, and its images, volumes and
 * networks, what nothing uses removed one by one or pruned at once. A location's only for an administrator, a guest's for
 * who manages its machine (DT9). */
export function DockerHostView() {
  const { t, formatNumber, formatAmount } = useI18n();
  const host = useHostParam();
  const admin = useSession().data?.user?.is_admin;
  const reached = useReached(host);
  const tab = useSearchParams()[0].get('tab') ?? undefined;
  const [removing, setRemoving] = useState<Removing>(null);
  const [pruning, setPruning] = useState<Pruned | null>(null);
  const [pruned, setPruned] = useState<string | null>(null);
  const removal = useDockerChange((given: NonNullable<Removing>) =>
    removeHeld(host, given.kind, given.ref),
  );
  const cleared = useDockerChange((given: Pruned) => prune(host, given));
  if (admin === false && !isGuestHost(host)) return <Navigate to="/computers" replace />;
  const shown = reached.data;
  const failure = reached.error ?? removal.error ?? cleared.error;
  const facts = shown && [
    `Docker ${shown.version}`,
    shown.os,
    shown.arch,
    shown.cpus && `${formatNumber(shown.cpus)} CPU`,
    shown.memory && formatSpace(shown.memory, formatAmount),
  ];
  return (
    <>
      <div className="flex w-full flex-col gap-4">
        <BackLink to={isGuestHost(host) ? pageOf(host) : '/computers/containers'}>
          {isGuestHost(host) ? host.split('/')[1] : t('docker.kind.containers')}
        </BackLink>
        <h2 className="text-lg font-semibold">{shown?.name ?? t('docker.host')}</h2>
        {shown && (
          <p className="text-sm text-muted">
            {[shown.address, ...(facts ?? [])].filter(Boolean).join(' · ')}
          </p>
        )}
        {failure && (
          <p className="text-sm whitespace-pre-wrap text-danger">{dockerError(failure, t)}</p>
        )}
        {pruned && (
          <p role="status" className="text-sm text-muted">
            {pruned}
          </p>
        )}
        {(shown || !reached.isError) && (
          <>
            {shown && shown.history.length > 1 && (
              <section aria-label={t('machine.page.pressure')}>
                <Load points={shown.history} memory={shown.memory ?? undefined} />
              </section>
            )}
            <Tabs
              key={tab}
              label={t('docker.host')}
              initial={tab}
              tabs={KINDS.map((kind) => ({
                id: kind,
                label: t(`docker.kind.${kind}`),
                content: () => (
                  <>
                    {kind === 'containers' ? (
                      <Stacks host={host} />
                    ) : (
                      <Listed host={host} kind={kind} onRemove={setRemoving} />
                    )}
                    <Prunes host={host} kind={kind} onPrune={setPruning} />
                  </>
                ),
              }))}
            />
          </>
        )}
      </div>
      {removing && (
        <ConfirmDialog
          heading={t('docker.removeTitle')}
          confirmLabel={t('docker.remove')}
          onConfirm={() => removal.mutate(removing, { onSettled: () => setRemoving(null) })}
          onClose={() => setRemoving(null)}
        >
          <strong>{removing.name}</strong>
        </ConfirmDialog>
      )}
      {pruning && (
        <ConfirmDialog
          heading={t(`docker.prune.${pruning}`)}
          confirmLabel={t('docker.pruneConfirm')}
          onConfirm={() =>
            cleared.mutate(pruning, {
              onSuccess: (result) =>
                setPruned(
                  t('docker.pruned')
                    .replace('{count}', formatNumber(result.removed))
                    .replace('{size}', formatSpace(result.reclaimed, formatAmount)),
                ),
              onSettled: () => setPruning(null),
            })
          }
          onClose={() => setPruning(null)}
        >
          {t(`docker.pruneWarning.${pruning}`)}
        </ConfirmDialog>
      )}
    </>
  );
}
