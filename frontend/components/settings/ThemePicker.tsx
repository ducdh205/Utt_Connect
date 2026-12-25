'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { THEME_LABELS, useTheme } from '@/lib/theme';
import { ChoiceCards } from './ChoiceCards';

/** Chọn giao diện sáng / tối / theo thiết bị. */
export function ThemePicker() {
  const [choice, setChoice] = useTheme();
  return (
    <ChoiceCards
      title="Màu giao diện"
      options={[
        { value: 'light', label: THEME_LABELS.light, icon: Sun },
        { value: 'dark', label: THEME_LABELS.dark, icon: Moon },
        { value: 'system', label: THEME_LABELS.system, icon: Monitor },
      ]}
      value={choice}
      onChange={setChoice}
    />
  );
}
