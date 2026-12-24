'use client';

import { useQuery } from '@tanstack/react-query';
import type { MessageDto, ReadersDto } from '@utt/shared';
import { Popover } from '@/components/ui/Popover';
import { apiFetch } from '@/lib/api';
import { formatTime } from '@/lib/time';

/** Làm mới trạng thái "đã xem" của tin cuối khi đang mở hội thoại (chưa có sự kiện đọc qua socket). */
const REFRESH_MS = 15_000;

/**
 * Dòng dưới tin cuối của mình: "Đã gửi ✓", "Đã xem" (một người nhận) hoặc "Đã xem bởi N"
 * (nhóm; bấm để xem tên ai đã xem, ai chưa) — như Messenger/Zalo.
 */
export function ReadStatus({ message }: { message: MessageDto }) {
  const { data } = useQuery({
    queryKey: ['reads', message.id],
    queryFn: () => apiFetch<ReadersDto>(`/conversations/${message.conversationId}/messages/${message.id}/reads`),
    refetchInterval: REFRESH_MS,
    retry: false,
  });

  const time = formatTime(message.createdAt);
  const read = data?.read ?? [];
  const unread = data?.unread ?? [];
  const total = read.length + unread.length;
  if (read.length === 0) return <span className="px-1 text-xs text-muted">đã gửi ✓ {time}</span>;
  if (total === 1) return <span className="px-1 text-xs text-muted">đã xem ✓✓ {time}</span>;

  const status = `${unread.length ? `đã xem bởi ${read.length}/${total}` : 'mọi người đã xem ✓✓'} · ${time}`;
  return (
    <Popover
      label={`Ai đã xem: ${status}`}
      placement="top-end"
      button={status}
      // Vùng bấm nới ra bằng ::after để dòng chữ vẫn thấp như "đã gửi".
      buttonClassName="relative block px-1 text-xs text-muted after:absolute after:-inset-y-3.5 after:inset-x-0 hover:underline"
      panelClassName="w-64 p-3 text-sm"
    >
      {() => (
        <>
          <p className="font-semibold">Đã xem ({read.length})</p>
          <ul className="mb-2 text-muted">
            {read.map((u) => (
              <li key={u.id}>{u.name}</li>
            ))}
          </ul>
          {unread.length > 0 && (
            <>
              <p className="font-semibold">Chưa xem ({unread.length})</p>
              <ul className="text-muted">
                {unread.map((u) => (
                  <li key={u.id}>{u.name}</li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </Popover>
  );
}
