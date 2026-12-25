'use client';

import { useDeviceChoice } from './device-choice';
import { FONT_SIZE_KEY } from './theme-boot';

const FONT_SIZES = ['normal', 'large', 'xlarge'] as const;
export type FontSize = (typeof FONT_SIZES)[number];
export const FONT_SIZE_LABELS: Record<FontSize, string> = { normal: 'Thường', large: 'Lớn', xlarge: 'Rất lớn' };

/** Cỡ chữ của máy này; globals.css đổi ra phần trăm trên cỡ chữ của trình duyệt. */
export function useFontSize(): [FontSize, (s: FontSize) => void] {
  const [size, setSize] = useDeviceChoice(FONT_SIZE_KEY, FONT_SIZES);
  return [
    size,
    (s) => {
      setSize(s);
      document.documentElement.dataset.fontSize = s;
    },
  ];
}
