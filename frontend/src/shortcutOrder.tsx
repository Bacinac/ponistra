import { ArrowDown, ArrowUp } from 'lucide-react';
import { IconButton } from './controls';
import { useI18n } from './i18n';

export const MAX_PINS = 12;

export function MoveShortcut({
  name,
  index,
  count,
  disabled,
  move,
}: {
  name: string;
  index: number;
  count: number;
  disabled: boolean;
  move: (from: number, to: number) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <IconButton
        label={`${t('computers.app.up')}: ${name}`}
        title={t('computers.app.up')}
        disabled={disabled || index === 0}
        onClick={() => move(index, index - 1)}
      >
        <ArrowUp size={14} aria-hidden />
      </IconButton>
      <IconButton
        label={`${t('computers.app.down')}: ${name}`}
        title={t('computers.app.down')}
        disabled={disabled || index === count - 1}
        onClick={() => move(index, index + 1)}
      >
        <ArrowDown size={14} aria-hidden />
      </IconButton>
    </>
  );
}
