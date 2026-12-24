'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { useTheme, type ThemeChoice } from '@/lib/theme';

const OPTIONS: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Sáng', icon: Sun },
  { value: 'dark', label: 'Tối', icon: Moon },
  { value: 'system', label: 'Theo thiết bị', icon: Monitor },
];

/** Chọn giao diện sáng / tối / theo thiết bị. */
export function ThemePicker() {
  const [choice, setChoice] = useTheme();
  return (
    <Card as="section" aria-labelledby="theme-h" className="flex flex-col gap-2 p-4">
      <h2 id="theme-h" className="text-lg font-bold text-brand">
        Giao diện
      </h2>
      <div role="radiogroup" aria-labelledby="theme-h" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,5.5rem),1fr))] gap-2">
        {OPTIONS.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={choice === value}
            onClick={() => setChoice(value)}
            className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-lg border font-semibold ${choice === value ? 'border-brand bg-brand-soft text-brand' : 'border-line text-ink hover:bg-hover'}`}
          >
            <Icon size={20} aria-hidden />
            {label}
          </button>
        ))}
      </div>
    </Card>
  );
}
