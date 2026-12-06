import { Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useI18n } from '../i18n';
import { ActionsMenu, MenuItem } from '../menu';
import { ContainerMenu, StateLabel, type Open } from './aside';
import type { Container } from './data';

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

export function Removal({ label, onSelect }: { label: string; onSelect: () => void }) {
  return (
    <ActionsMenu>
      <MenuItem icon={Trash2} label={label} onSelect={onSelect} />
    </ActionsMenu>
  );
}

/** The containers of one Docker host as rows, the same on the host's page and in the list of every
 * host: the name, where it runs from, its state and what it does from its row. A stopped one is
 * removed from a row only where `onRemove` is given. */
export function ContainerRows({
  host,
  containers,
  onOpen,
  onFailed,
  onRemove,
}: {
  host: string;
  containers: Container[];
  onOpen: (open: Open) => void;
  onFailed: (error: Error | null) => void;
  onRemove?: (container: Container) => void;
}) {
  const { t } = useI18n();
  return (
    <Rows>
      {containers.map((each) => (
        <Row
          key={each.id}
          title={each.name}
          detail={[each.project, each.image, each.status, ...each.ports]
            .filter(Boolean)
            .join(' · ')}
        >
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
