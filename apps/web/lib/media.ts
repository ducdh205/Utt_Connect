'use client';

import { useSyncExternalStore } from 'react';

/** true khi khớp media query; lúc dựng trên máy chủ luôn false (giao diện điện thoại trước). */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export const useIsDesktop = () => useMedia('(min-width: 1024px)');
