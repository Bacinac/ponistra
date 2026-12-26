import { useI18n } from '../i18n';
import { Meter } from '../machines/parts';
import { useFormats } from '../machines/words';
import type { Site } from './data';

export function InternetGauge({
  direction,
  measurements,
  current,
}: {
  direction: 'down' | 'up';
  measurements: Site['measurements'];
  current?: number;
}) {
  const { t } = useI18n();
  const { rate } = useFormats();
  const label = t(direction === 'down' ? 'sites.internet.down' : 'sites.internet.up');
  const peak = measurements?.[direction];
  const scale = Math.max(measurements?.down ?? 0, measurements?.up ?? 0);
  const fraction = scale ? (peak ?? 0) / scale : 0;
  const arc = 'M 16 104 A 88 88 0 0 1 192 104';
  return (
    <div className="min-w-0 text-center tabular-nums">
      <h4 className="font-medium">{label}</h4>
      <svg viewBox="0 0 208 116" aria-hidden="true" className="mx-auto w-full max-w-56">
        <g fill="none" strokeWidth="12" strokeLinecap="round">
          <path d={arc} className="stroke-line" />
          <path
            d={arc}
            pathLength="1"
            strokeDasharray="1"
            strokeDashoffset={1 - fraction}
            className="stroke-accent motion-safe:transition-[stroke-dashoffset] motion-safe:duration-700"
            opacity={fraction ? 1 : 0}
          />
        </g>
        {Array.from({ length: 11 }, (_, i) => (
          <path
            key={i}
            d={i % 5 ? 'M 29 104 h 5' : 'M 29 104 h 10'}
            transform={`rotate(${i * 18} 104 104)`}
            className="stroke-muted"
            strokeWidth="1.5"
          />
        ))}
        {peak != null ? (
          <g
            className="origin-[104px_104px] fill-accent motion-safe:transition-transform motion-safe:duration-700"
            style={{ transform: `rotate(${fraction * 180}deg)` }}
          >
            <path d="M 28 104 L 104 100 L 104 108 Z" />
            <circle cx="104" cy="104" r="6" />
          </g>
        ) : null}
      </svg>
      {scale > 0 && (
        <div className="mx-auto flex max-w-56 justify-between text-xs text-muted">
          <span>0</span>
          <span>{rate(scale)}</span>
        </div>
      )}
      <div className="text-sm text-muted">{t('sites.internet.peak')}</div>
      <div className="text-xl font-semibold text-accent">{peak != null ? rate(peak) : '—'}</div>
      <div className="text-sm">
        {t('sites.internet.now')} {current != null ? rate(current) : '—'}
        {current != null && peak ? (
          <Meter narrow label={label} kind="progress" share={(100 * current) / peak} said={null} />
        ) : null}
      </div>
    </div>
  );
}
