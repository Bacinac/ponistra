import { initials } from './people';
import { Globe } from 'lucide-react';
import type { Grantee } from './tree';

export function Badge({ grantee }: { grantee: Grantee }) {
  const shape = grantee.kind === 'user' ? 'rounded-full' : 'rounded';
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center bg-selected size-8 text-xs font-semibold text-ink ${shape}`}
    >
      {grantee.kind === 'everyone' ? <Globe size={16} /> : initials(grantee.name!)}
    </span>
  );
}
