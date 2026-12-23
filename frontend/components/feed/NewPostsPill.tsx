'use client';

import { ArrowUp } from 'lucide-react';
import { useState } from 'react';

const MAX_SHOWN = 99;

/** Nút nổi "Có N bài viết mới". Không chiếm chỗ nên hiện ra không đẩy nội dung đang đọc. */
export function NewPostsPill({ count, onShow }: { count: number; onShow: () => Promise<void> }) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');

  async function show() {
    if (state === 'busy') return;
    setState('busy');
    try {
      await onShow();
      setState('idle');
    } catch {
      setState('failed');
    }
  }

  const label =
    state === 'busy'
      ? 'Đang tải bài mới...'
      : state === 'failed'
        ? 'Chưa tải được, bấm để thử lại'
        : count > MAX_SHOWN
          ? `Có hơn ${MAX_SHOWN} bài viết mới`
          : `Có ${count} bài viết mới`;

  return (
    <div role="status" className="pointer-events-none sticky top-24 z-30 -mb-4 flex h-0 justify-center">
      {(count > 0 || state !== 'idle') && (
        <button
          type="button"
          data-testid="new-posts"
          onClick={() => void show()}
          className="pointer-events-auto flex h-11 -translate-y-2/3 items-center gap-2 rounded-full bg-accent px-4 font-bold whitespace-nowrap text-on-accent shadow-[0_2px_8px_rgb(0_0_0/0.3)]"
        >
          <ArrowUp size={18} aria-hidden />
          {label}
        </button>
      )}
    </div>
  );
}
