'use client';

import { ArrowUp } from 'lucide-react';
import { useState } from 'react';

const MAX_SHOWN = 99;

/**
 * Nút nổi "Có N bài viết mới". Ở đầu trang nó nằm vừa khoảng trống giữa hàng chủ đề và bài đầu tiên (khoảng này để sẵn,
 * nên nút hiện ra không đẩy nội dung); cuộn xuống thì dính ở mép trên.
 */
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
    <div role="status" className="pointer-events-none sticky top-22 z-30 flex h-0 justify-center lg:top-8">
      {(count > 0 || state !== 'idle') && (
        <button
          type="button"
          data-testid="new-posts"
          onClick={() => void show()}
          className="pointer-events-auto flex min-h-11 max-w-full -translate-y-4.5 items-center gap-2 self-start rounded-full bg-accent px-4 font-bold text-on-accent shadow-float"
        >
          <ArrowUp size={18} aria-hidden />
          {label}
        </button>
      )}
    </div>
  );
}
