'use client';

import { useEffect, useState } from 'react';
import { THEME_KEY as KEY } from './theme-boot';

export type ThemeChoice = 'system' | 'light' | 'dark';

function apply(choice: ThemeChoice) {
  const dark = choice === 'dark' || (choice === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  // Thẻ do THEME_BOOT_SCRIPT tạo.
  document
    .querySelector('meta[name=theme-color]')
    ?.setAttribute('content', getComputedStyle(root).getPropertyValue('--surface'));
}

function read(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

/** Lựa chọn giao diện của máy này (lưu ở trình duyệt). THEME_BOOT_SCRIPT lo phần đổi theo máy khi chọn "Theo thiết bị". */
export function useTheme(): [ThemeChoice, (c: ThemeChoice) => void] {
  const [choice, setChoice] = useState<ThemeChoice>('system');
  useEffect(() => setChoice(read()), []);
  return [
    choice,
    (c) => {
      try {
        localStorage.setItem(KEY, c);
      } catch {
        /* chế độ riêng tư: vẫn đổi cho phiên này */
      }
      apply(c);
      setChoice(c);
    },
  ];
}
