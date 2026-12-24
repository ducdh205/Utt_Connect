import { Search } from 'lucide-react';

/** Ô tìm bo tròn có kính lúp. */
export function SearchField({
  label,
  onChange,
  className = 'bg-surface',
  ...input
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'>) {
  return (
    <label
      className={`flex min-h-11 items-center gap-2 rounded-full px-4 focus-within:ring-2 focus-within:ring-info ${className}`}
    >
      <Search size={18} aria-hidden className="shrink-0 text-muted" />
      <input
        {...input}
        type="search"
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11 min-w-0 flex-1 bg-transparent text-base text-ink focus:outline-none"
      />
    </label>
  );
}
