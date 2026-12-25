import { Search } from 'lucide-react';
import type { InputHTMLAttributes, Ref } from 'react';
import { Input } from './controls';
import { TOUCH } from './styles';

const TOOLBAR = `${TOUCH} min-w-0 rounded border border-transparent bg-surface py-1.5 pr-2 pl-8 text-sm text-ink outline-none placeholder:text-muted focus:border-focus @max-[46rem]/toolbar:cursor-pointer @max-[46rem]/toolbar:text-transparent @max-[46rem]/toolbar:placeholder:text-transparent @max-[46rem]/toolbar:focus:cursor-text @max-[46rem]/toolbar:focus:text-ink @max-[46rem]/toolbar:focus:placeholder:text-muted @min-[46rem]/toolbar:border-line @min-[46rem]/toolbar:pr-16`;

/** The field every list is searched with: its label as the placeholder, a magnifier before it.
 * The rest goes to the field itself, so a search that offers a list (a combobox) is this field too.
 * `toolbar` is the app bar's search, which folds to its magnifier where the bar is narrow and
 * leaves room at its end for the shortcut beside it. */
export function SearchField({
  label,
  value,
  onChange,
  className = 'min-w-0 flex-1',
  inputClass = '',
  toolbar,
  ref,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'className'> & {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** The field's place in its row. */
  className?: string;
  inputClass?: string;
  toolbar?: boolean;
  ref?: Ref<HTMLInputElement>;
}) {
  return (
    <label className={`relative ${className}`}>
      <Search
        size={toolbar ? 16 : 14}
        aria-hidden
        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted ${toolbar ? 'left-2.5' : 'left-2'}`}
      />
      <Input
        ref={ref}
        type="search"
        autoComplete="off"
        placeholder={label}
        aria-label={label}
        {...rest}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        density={toolbar ? 'bare' : undefined}
        className={`w-full ${toolbar ? TOOLBAR : 'pl-7'} ${inputClass}`}
      />
    </label>
  );
}
