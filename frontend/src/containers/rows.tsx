import { Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatSize } from '../explorer';
import { useI18n } from '../i18n';
import { ActionsMenu, MenuItem } from '../menu';
import { ContainerMenu, StateLabel, type Open } from './aside';
import { useUsage, type Container } from './data';

export function Rows({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-line rounded border border-line">{children}</ul>;
}

export function Row({
  title,
  detail,
  children,
}: {
  title: string;
  detail: string;
  children?: ReactNode;
}) {
  return (
    <li className="flex items-center gap-2 px-3 py-1.5">
      <div className="min-w-0 flex-1">
        <p className="truncate">{title}</p>
        <p className="truncate text-xs text-muted">{detail}</p>
      </div>
      {children}
    </li>
  );
}

/** Why a host gave no containers, in the place of their rows. */
export function HostFailure({ children }: { children: ReactNode }) {
  return (
    <p className="rounded border border-line px-3 py-1.5 text-sm whitespace-pre-wrap text-danger">
      {children}
    </p>
  );
}

export function Removal({ label, onSelect }: { label: string; onSelect: () => void }) {
  return (
    <ActionsMenu>
      <MenuItem icon={Trash2} label={label} onSelect={onSelect} />
    </ActionsMenu>
  );
}

/** The containers of one Docker host as rows, the same wherever they are listed: the name, where
 * it runs from, what it takes while it runs, its state and what it does from its row. Under its
 * stack's heading (`inStack`) a row does not name the stack. A stopped one is removed from a row
 * only where `onRemove` is given. */
export function ContainerRows({
  host,
  containers,
  onOpen,
  onFailed,
  onRemove,
  inStack = false,
}: {
  host: string;
  containers: Container[];
  onOpen: (open: Open) => void;
  onFailed: (error: Error | null) => void;
  onRemove?: (container: Container) => void;
  inStack?: boolean;
}) {
  const { t, formatNumber } = useI18n();
  const usage = useUsage(
    host,
    containers.some((each) => each.state === 'running'),
  ).data;
  const taken = (each: Container) => {
    const found = each.state === 'running' ? usage?.[each.id] : undefined;
    if (!found) return [];
    return [`CPU ${formatNumber(found.cpu)} %`, formatSize(found.memory, formatNumber)];
  };
  return (
    <Rows>
      {containers.map((each) => (
        <Row
          key={each.id}
          title={each.name}
          detail={[!inStack && each.project, each.image, each.status, ...each.ports]
            .filter(Boolean)
            .join(' · ')}
        >
          <span className="text-right text-xs whitespace-nowrap text-muted tabular-nums">
            {taken(each).join(' · ')}
          </span>
          <StateLabel container={each} />
          <ContainerMenu host={host} container={each} onOpen={onOpen} onFailed={onFailed} />
          {onRemove && each.state !== 'running' && (
            <Removal label={t('docker.remove')} onSelect={() => onRemove(each)} />
          )}
        </Row>
      ))}
    </Rows>
  );
}
