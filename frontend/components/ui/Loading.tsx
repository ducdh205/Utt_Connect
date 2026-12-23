'use client';

import { useEffect } from 'react';
import { announce } from '@/lib/announce';

/** Khớp với animation-delay của .loading trong globals.css. */
const DELAY_MS = 200;

/** Bọc khung chờ: chỉ hiện (và báo `label` cho trình đọc màn hình) khi đã chờ quá 200ms, mạng nhanh thì không nháy. */
export function Loading({ label, children }: { label: string; children: React.ReactNode }) {
  useEffect(() => {
    const t = setTimeout(() => announce(label), DELAY_MS);
    return () => {
      clearTimeout(t);
      announce('');
    };
  }, [label]);
  return (
    <div data-testid="loading" aria-busy="true" className="loading flex flex-col gap-4">
      {children}
    </div>
  );
}
