import { Search } from 'lucide-react';
import { field } from './styles';

/** The field every list is searched with: its label as the placeholder, a magnifier before it. */
export function SearchField({
  label,
  value,
  onChange,
  autoFocus,
  className = 'min-w-0 flex-1',
  inputClass = '',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
  /** The field's place in its row. */
  className?: string;
  inputClass?: string;
}) {
  return (
    <label className={`relative ${className}`}>
      <Search
        size={14}
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-muted"
      />
      <input
        type="search"
        autoComplete="off"
        value={value}
        autoFocus={autoFocus}
        onChange={(event) => onChange(event.target.value)}
        placeholder={label}
        aria-label={label}
        className={`${field} w-full pl-7 ${inputClass}`}
      />
    </label>
  );
}
