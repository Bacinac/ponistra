import { Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { ActionsMenu, MenuItem } from '../menu';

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
