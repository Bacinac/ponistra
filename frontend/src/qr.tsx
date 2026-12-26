import { useMemo } from 'react';
import { encode } from 'uqr';

export function Qr({ text, label }: { text: string; label: string }) {
  const modules = useMemo(() => encode(text, { ecc: 'M', border: 2 }).data, [text]);
  const path = modules
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')))
    .join('');
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${modules.length} ${modules.length}`}
      shapeRendering="crispEdges"
      className="size-56 rounded bg-scan text-scan-ink"
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
}
