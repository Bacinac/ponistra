import { Play, RotateCw, ScrollText, Square, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button } from '../controls';
import { MenuItem, RowActions } from '../menu';
import { Modal } from '../dialogs';
import { useI18n } from '../i18n';
import {
  useServerAction,
  useServerCommand,
  useWatch,
  watchError,
  type CommandAction,
  type CommandOf,
  type Server,
  type ServerCommand,
} from './data';

const LABELS = {
  start: 'docker.start',
  stop: 'docker.stop',
  restart: 'docker.restart',
  logs: 'docker.logs',
} as const;

const ICONS: Record<CommandAction, LucideIcon> = {
  start: Play,
  stop: Square,
  restart: RotateCw,
  logs: ScrollText,
};

/** What can be done to a container or a service of a server without Ponistra OS, from here: the
 * first action a soft button, the others and `more` in its ⋯, the command followed until the
 * server tells how it ended, a log opened in a dialog. */
export function ServerActions({
  server,
  of,
  name,
  actions,
  more,
}: {
  server: number;
  of: CommandOf;
  name: string;
  actions: CommandAction[];
  more?: ReactNode;
}) {
  const { t } = useI18n();
  const watch = useWatch(String(server)).data;
  const ask = useServerAction(server);
  const [asked, setAsked] = useState<number | null>(null);
  const [reading, setReading] = useState(false);
  const command = useServerCommand(server, asked).data;
  const going = command?.state === 'waiting' || command?.state === 'running';
  const able = watch?.kind === 'server' && watch.listening && !watch.outdated;
  const disabled = !able || ask.isPending || going;
  const run = (action: CommandAction) =>
    ask.mutate(
      { of, action, name },
      {
        onSuccess: (given) => {
          setAsked(given.id);
          setReading(action === 'logs');
        },
      },
    );
  const [first, ...rest] = actions;
  return (
    <span className="flex flex-col items-end">
      <RowActions
        main={
          first && (
            <Button tone="soft" disabled={disabled} onClick={() => run(first)}>
              {t(LABELS[first])}
            </Button>
          )
        }
      >
        {rest.map((action) => (
          <MenuItem
            key={action}
            icon={ICONS[action]}
            label={t(LABELS[action])}
            disabled={disabled}
            onSelect={() => run(action)}
          />
        ))}
        {more}
      </RowActions>
      {command && command.action !== 'logs' && <Outcome command={command} />}
      {ask.error && (
        <span role="alert" className="text-sm text-danger">
          {watchError(ask.error, t)}
        </span>
      )}
      {reading && command && (
        <Modal
          heading={t('docker.logsOf').replace('{name}', name)}
          wide
          onClose={() => setReading(false)}
        >
          {command.output === undefined || going ? (
            <Outcome command={command} />
          ) : (
            <>
              <pre
                tabIndex={0}
                role="log"
                aria-label={t('docker.logsOf').replace('{name}', name)}
                className="h-[60dvh] overflow-auto rounded border border-line bg-raised p-2 font-mono text-xs break-all whitespace-pre-wrap"
              >
                {command.output}
              </pre>
              {command.state !== 'done' && <Outcome command={command} />}
            </>
          )}
        </Modal>
      )}
    </span>
  );
}

function Outcome({ command }: { command: ServerCommand }) {
  const { t } = useI18n();
  if (command.state === 'done') return null;
  if (command.state === 'waiting' || command.state === 'running')
    return <span className="text-xs text-muted">{t(`watches.command.${command.state}`)}</span>;
  const said =
    command.state === 'failed'
      ? t('watches.command.failed').replace('{code}', String(command.code))
      : t(`watches.command.${command.state}`);
  return (
    <span role="alert" className="text-sm whitespace-pre-wrap text-danger">
      {said}
      {command.action !== 'logs' && command.output ? `: ${command.output.trim()}` : ''}
    </span>
  );
}

/** Said once on a server's page while commands cannot reach it, its script being older than
 * them or its listener not asking, or while its script is older than the one Ponistra installs. */
export function Listening({ server }: { server: Server }) {
  const { t } = useI18n();
  if (!server.heard_at) return null;
  const said = server.outdated
    ? 'watches.outdated'
    : !server.listening
      ? server.computer
        ? 'watches.agentOffline'
        : 'watches.notListening'
      : server.older
        ? 'watches.older'
        : null;
  if (!said) return null;
  return (
    <p role="alert" className="text-sm text-danger">
      {t(said)}
    </p>
  );
}
