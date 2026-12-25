'use client';

import { useDeviceChoice } from './device-choice';
import { THEME_KEY } from './theme-boot';

const THEMES = ['system', 'light', 'dark'] as const;
export type ThemeChoice = (typeof THEMES)[number];
export const THEME_LABELS: Record<ThemeChoice, string> = { light: 'Sáng', dark: 'Tối', system: 'Theo thiết bị' };

function apply(choice: ThemeChoice) {
  const dark = choice === 'dark' || (choice === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  // Thẻ do BOOT_SCRIPT tạo.
  document
    .querySelector('meta[name=theme-color]')
    ?.setAttribute('content', getComputedStyle(root).getPropertyValue('--surface'));
}

/** Lựa chọn giao diện của máy này. BOOT_SCRIPT lo phần đổi theo máy khi chọn "Theo thiết bị". */
export function useTheme(): [ThemeChoice, (c: ThemeChoice) => void] {
  const [choice, setChoice] = useDeviceChoice(THEME_KEY, THEMES);
  return [
    choice,
    (c) => {
      setChoice(c);
      apply(c);
    },
  ];
}
