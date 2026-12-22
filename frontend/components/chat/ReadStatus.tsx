'use client';

import { useQuery } from '@tanstack/react-query';
import type { MessageDto, ReadersDto } from '@utt/shared';
import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { formatTime } from '@/lib/time';

/** Làm mới trạng thái "đã xem" của tin cuối khi đang mở hội thoại (chưa có sự kiện đọc qua socket). */
const REFRESH_MS = 15_000;

/**
 * Dòng dưới tin cuối của mình: "Đã gửi ✓", "Đã xem" (một người nhận) hoặc "Đã xem bởi N"
 * (nhóm; bấm để xem tên ai đã xem, ai chưa) — như Messenger/Zalo.
 */
export function ReadStatus({ message }: { message: MessageDto }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const { data } = useQuery({
    queryKey: ['reads', message.id],
    queryFn: () => apiFetch<ReadersDto>(`/conversations/${message.conversationId}/messages/${message.id}/reads`),
    refetchInterval: REFRESH_MS,
    retry: false,
  });

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e.target instanceof Node && root.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  const time = formatTime(message.createdAt);
  const read = data?.read ?? [];
  const total = read.length + (data?.unread.length ?? 0);
  if (read.length === 0) return <span className="px-1 text-xs text-muted">đã gửi ✓ {time}</span>;
  if (total === 1) return <span className="px-1 text-xs text-muted">đã xem ✓✓ {time}</span>;

  return (
    <div ref={root} className="relative px-1">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="text-xs text-muted hover:underline"
      >
        {read.length === total ? `mọi người đã xem ✓✓` : `đã xem bởi ${read.length}/${total}`} · {time}
      </button>
      {open && data && (
        <div
          role="dialog"
          aria-label="Ai đã xem"
          className="absolute right-0 bottom-full z-30 mb-1 max-h-72 w-64 overflow-y-auto rounded-lg bg-surface p-3 text-sm text-ink shadow-[0_4px_16px_rgb(0_0_0/0.2)]"
        >
          <p className="font-semibold">Đã xem ({data.read.length})</p>
          <ul className="mb-2 text-muted">
            {data.read.map((u) => (
              <li key={u.id}>{u.name}</li>
            ))}
          </ul>
          {data.unread.length > 0 && (
            <>
              <p className="font-semibold">Chưa xem ({data.unread.length})</p>
              <ul className="text-muted">
                {data.unread.map((u) => (
                  <li key={u.id}>{u.name}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
