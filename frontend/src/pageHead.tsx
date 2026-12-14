import { Play, RotateCw, Square } from 'lucide-react';
import type { ReactNode } from 'react';
import type { RowAction } from './choice';
import { Button } from './controls';
import type { useI18n } from './i18n';
import { ContextMenuArea } from './menu';
import { useMenuPress } from './press';

/** A page's head: its name with its state beside it, a line under them, and the page's actions on
 * the right, the rare and the destructive among them in a ⋯ menu. `menu` is what a press or a
 * right click on the name offers. A page within another's head, as a guest's within its server's,
 * is `nested`. */
export function PageHead({
  title,
  state,
  under,
  actions,
  menu,
  nested = false,
}: {
  title: ReactNode;
  state?: ReactNode;
  under?: ReactNode;
  actions?: ReactNode;
  menu?: ReactNode;
  nested?: boolean;
}) {
  const press = useMenuPress();
  const Heading = nested ? 'h2' : 'h1';
  const heading = (
    <Heading
      {...(menu ? press : {})}
      className="min-w-0 truncate text-lg font-semibold select-none [-webkit-touch-callout:none]"
    >
      {title}
    </Heading>
  );
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          {menu ? <ContextMenuArea items={menu}>{heading}</ContextMenuArea> : heading}
          {state}
        </div>
        {under && <div className="min-w-0 text-sm text-muted">{under}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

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

/** The actions of `runActions` in a page's head. */
export function RunButtons({ actions }: { actions: RowAction[] }) {
  return actions.map(({ icon: Icon, label, disabled, onSelect }) => (
    <Button key={label} disabled={disabled} onClick={onSelect}>
      <Icon size={16} aria-hidden />
      {label}
    </Button>
  ));
}
