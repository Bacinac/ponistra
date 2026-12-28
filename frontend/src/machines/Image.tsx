import { Pin } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Headed } from '../headed';
import { Cancel, ConfirmDialog, Labelled, Modal } from '../dialogs';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { useAgent, useImage, useMachineWrite, useRestartReasons } from './api';
import type {
  Channel,
  Deployment,
  ImageAction,
  ImageStatus,
  Machine,
  RestartReason,
  Role,
} from './contract';
import { RestartForced, RestartReasons } from './Restart';
import { Fact, Facts, Failure, Loaded, table } from './parts';
import { useFormats } from './words';
import { Button, Input, Status, Tip } from '../controls';

/** What the machine runs: its versions, where the next comes from and the role it has. */
export function Image({ os }: { os: Machine['os'] }) {
  const { t } = useI18n();
  const image = useImage();
  const agent = useAgent();
  const facts = (
    <Facts>
      <Fact label="machine.os">
        {os.name} {os.version} · {t(`machine.variant.${os.variant}`)}
      </Fact>
      <Fact label="machine.kernel">{os.kernel}</Fact>
      <Fact label="machine.agent">{agent.data?.version ?? <Failure error={agent.error} />}</Fact>
      <Fact label="machine.image.follows">
        <span className="font-mono text-xs break-all">{image.data?.follows ?? os.image}</span>
      </Fact>
    </Facts>
  );
  return image.data ? (
    <ImageParts image={image.data} base={os.variant === 'base'}>
      {facts}
    </ImageParts>
  ) : (
    <Headed heading={t('machine.image')}>
      <Loaded query={image}>{() => null}</Loaded>
      {facts}
    </Headed>
  );
}

const CHANNELS: Exclude<Channel, ''>[] = ['stable', 'test'];
const TO_CHANNEL = {
  stable: 'machine.channel.toStable',
  test: 'machine.channel.toTest',
} as const satisfies Record<Exclude<Channel, ''>, MessageKey>;

const ACTIONS: { action: Exclude<ImageAction, 'role' | 'channel'>; label: MessageKey }[] = [
  { action: 'check', label: 'machine.image.check' },
  { action: 'update', label: 'machine.image.update' },
  { action: 'rollback', label: 'machine.image.rollback' },
];

function ImageParts({
  image,
  base,
  children,
}: {
  image: ImageStatus;
  base: boolean;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const format = useFormats();
  // The agent stages nothing while the pair's other side would not take over, as any restart
  // applies what is staged, unless it is told to: each such action asks first.
  const { reasons, outdated } = useRestartReasons(base);
  const held = reasons.filter((each) => each.kind === 'pair');
  const force = held.length > 0;
  const start = useMachineWrite((api, action: ImageAction) =>
    api.send('POST', `/v1/image/${action}`, force && action !== 'check' ? { force } : undefined),
  );
  const switchChannel = useMachineWrite((api, channel: Channel) =>
    api.send('POST', '/v1/image/channel', { channel, ...(force && { force }) }),
  );
  const [switching, setSwitching] = useState(false);
  const [asking, setAsking] = useState<{ label: string; run: () => void } | null>(null);
  const asked = (label: string, run: () => void) => (force ? setAsking({ label, run }) : run());
  const { job } = image;
  const running = !!job && !job.finished_at;
  const newer =
    !!image.available && image.available.digest !== (image.staged ?? image.booted)?.digest;
  const targets = CHANNELS.filter((channel) => channel !== image.channel);
  const versions: [MessageKey, Deployment | null][] = [
    ['machine.image.booted', image.booted],
    ['machine.image.staged', image.staged],
    ['machine.image.available', newer ? image.available : null],
    ['machine.image.previous', image.rollback],
  ];
  return (
    <>
      <Headed
        heading={t('machine.image')}
        action={
          <div className="flex flex-wrap gap-2">
            {ACTIONS.map(({ action, label }) => (
              <Button
                key={action}
                tone={action === 'update' && newer ? 'primary' : 'plain'}
                disabled={
                  running ||
                  start.isPending ||
                  (action === 'rollback' && !image.rollback) ||
                  (action === 'update' && !newer)
                }
                onClick={() =>
                  action === 'check'
                    ? start.mutate(action)
                    : asked(t(label), () => start.mutate(action))
                }
              >
                {t(label)}
              </Button>
            ))}
          </div>
        }
      >
        <RestartReasons reasons={held} outdated={outdated} />
        <Failure error={start.error} />
        {job && (
          <p className="flex flex-wrap items-center gap-2 text-sm" role="status">
            <Status
              state={running ? 'busy' : job.error ? 'critical' : 'ok'}
              label={[
                t(
                  running
                    ? 'machine.job.running'
                    : job.error
                      ? 'machine.job.error'
                      : 'machine.job.ok',
                ),
                job.error,
              ]
                .filter(Boolean)
                .join(': ')}
            />
            <span>
              {t(`machine.image.job.${job.action}`)}
              {job.target && <span className="font-mono text-xs"> {job.target}</span>}
            </span>
            <span className="text-muted">
              {format.date(job.started_at)}
              {job.finished_at && ` – ${format.date(job.finished_at)}`}
            </span>
          </p>
        )}
        {image.rollback_queued && (
          <p className="text-sm font-medium">{t('machine.image.rollbackQueued')}</p>
        )}
        <table className={table} aria-label={t('machine.image.deployments')}>
          <tbody>
            {versions.map(
              ([label, deployment]) =>
                deployment && (
                  <tr key={label}>
                    <th scope="row" className="pt-1.5">
                      {t(label)}
                    </th>
                    <td className="font-medium" title={deployment.digest}>
                      {deployment.version || '—'}
                    </td>
                    <td className="text-muted">{format.date(deployment.timestamp || null)}</td>
                    <td>
                      {deployment.pinned && (
                        <Tip text={t('machine.image.pinned')}>
                          <Pin aria-hidden size={14} className="text-muted" />
                        </Tip>
                      )}
                    </td>
                  </tr>
                ),
            )}
          </tbody>
        </table>
        {children}
      </Headed>
      <Headed
        heading={t('machine.channel')}
        action={
          !image.follows.includes('@') && (
            <div className="flex flex-wrap gap-2">
              {targets.map((channel) => (
                <Button
                  key={channel}
                  disabled={running || switchChannel.isPending}
                  onClick={() => asked(t(TO_CHANNEL[channel]), () => switchChannel.mutate(channel))}
                >
                  {t(TO_CHANNEL[channel])}
                </Button>
              ))}
            </div>
          )
        }
      >
        <p className="text-sm">
          {image.channel ? t(`machine.channel.${image.channel}`) : t('machine.channel.pinned')}
        </p>
        <Failure error={switchChannel.error} />
      </Headed>
      <Headed
        heading={t('machine.role')}
        action={
          <Button disabled={running || start.isPending} onClick={() => setSwitching(true)}>
            {t(image.role === 'server' ? 'machine.role.toWorkstation' : 'machine.role.toServer')}
          </Button>
        }
      >
        <p className="text-sm">
          {image.role ? t(`machine.role.name.${image.role}`) : '—'}
          {image.staged_role && image.staged_role !== image.role && (
            <span>
              {' '}
              · <span className="text-muted">{t('machine.image.staged')}</span>{' '}
              <span className="font-medium">{t(`machine.role.name.${image.staged_role}`)}</span>
            </span>
          )}
        </p>
      </Headed>
      {switching && (
        <RoleSwitch
          role={image.role === 'server' ? 'workstation' : 'server'}
          held={held}
          onClose={() => setSwitching(false)}
        />
      )}
      {asking && (
        <ConfirmDialog
          heading={asking.label}
          confirmLabel={asking.label}
          onConfirm={asking.run}
          onClose={() => setAsking(null)}
        >
          <RestartForced reasons={held} />
        </ConfirmDialog>
      )}
    </>
  );
}

/** The other role's image staged: the hypervisor and the desktop are one machine's two roles. */
function RoleSwitch({
  role,
  held,
  onClose,
}: {
  role: Role;
  held: RestartReason[];
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [url, setUrl] = useState('');
  const change = useMachineWrite(
    (api, body: object) => api.send('POST', '/v1/image/role', body),
    onClose,
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    change.mutate({
      role,
      ...(url.trim() && { ponistra_url: url.trim() }),
      ...(held.length > 0 && { force: true }),
    });
  };
  return (
    <Modal
      heading={t(role === 'workstation' ? 'machine.role.toWorkstation' : 'machine.role.toServer')}
      onClose={onClose}
    >
      <form onSubmit={submit} className="flex flex-col gap-3">
        <p className="text-sm">
          {t(role === 'workstation' ? 'machine.role.workstationText' : 'machine.role.serverText')}
          <RestartForced reasons={held} />
        </p>
        {role === 'workstation' && (
          <Labelled label={t('machine.role.ponistraUrl')}>
            {(id) => (
              <Input
                id={id}
                type="url"
                value={url}
                placeholder="https://"
                onChange={(event) => setUrl(event.target.value)}
                spellCheck={false}
              />
            )}
          </Labelled>
        )}
        <Failure error={change.error} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <Button tone="primary" type="submit" disabled={change.isPending}>
            {t('machine.role.stage')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
