import { X } from 'lucide-react';
import { IconButton } from './controls';

export function RemoveButton({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <IconButton label={label} disabled={disabled} onClick={onClick}>
      <X size={16} aria-hidden />
    </IconButton>
  );
}
