'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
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
    <section
      aria-labelledby="theme-h"
      className="flex flex-col gap-2 rounded-lg bg-surface p-4 shadow-[0_1px_2px_rgb(0_0_0/0.12)]"
    >
      <h2 id="theme-h" className="text-lg font-bold text-brand">
        Giao diện
      </h2>
      <div role="radiogroup" aria-labelledby="theme-h" className="grid grid-cols-3 gap-2">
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
    </section>
  );
}
