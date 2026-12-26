import { Play, RotateCw, Square } from 'lucide-react';
import type { RowAction } from './choice';
import type { useI18n } from './i18n';

export type Run = 'start' | 'restart' | 'stop';

const RUNS = [
  ['start', Play],
  ['restart', RotateCw],
  ['stop', Square],
] as const;

/** Starting, restarting and stopping one thing or the things chosen, a guest or a container, in
 * this order wherever they stand; `off` holds what cannot be done now. */
export function runActions(
  t: ReturnType<typeof useI18n>['t'],
  off: Record<Run, boolean>,
  run: (action: Run) => void,
): RowAction[] {
  return RUNS.map(([action, icon]) => ({
    icon,
    label: t(`machine.guest.${action}`),
    disabled: off[action],
    onSelect: () => run(action),
  }));
}
