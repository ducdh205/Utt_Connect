import type { LucideIcon } from 'lucide-react';
import { useId } from 'react';
import { Card } from '@/components/ui/Card';

/** Nhóm lựa chọn xếp thành ô, chọn một. Dùng ô tròn của trình duyệt nên phím mũi tên đi giữa các ô được sẵn. */
export function ChoiceCards<T extends string>({
  title,
  options,
  value,
  onChange,
  children,
}: {
  title: string;
  options: { value: T; label: string; icon?: LucideIcon }[];
  value: T;
  onChange: (value: T) => void;
  children?: React.ReactNode;
}) {
  const name = useId();
  return (
    <Card className="flex flex-col gap-3 p-4">
      <fieldset className="min-w-0">
        <legend className="mb-2 text-lg font-bold text-brand">{title}</legend>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,5.5rem),1fr))] gap-2">
          {options.map(({ value: v, label, icon: Icon }) => (
            <label
              key={v}
              className="flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-line p-2 text-center font-semibold hover:bg-hover has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand"
            >
              {Icon && <Icon size={20} aria-hidden />}
              {label}
              <input
                type="radio"
                name={name}
                checked={value === v}
                onChange={() => onChange(v)}
                className="h-5 w-5 shrink-0 accent-brand"
              />
            </label>
          ))}
        </div>
      </fieldset>
      {children}
    </Card>
  );
}
