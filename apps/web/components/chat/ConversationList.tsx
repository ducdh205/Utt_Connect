'use client';

import type { ConversationDto } from '@utt/shared';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { useConversations } from '@/lib/chat';
import { ApiError } from '@/lib/api';
import { formatShort } from '@/lib/time';

function preview(c: ConversationDto): string {
  const m = c.lastMessage;
  if (!m) return 'Chưa có tin nhắn';
  const text = m.body || (m.attachments.length ? '[Tệp đính kèm]' : '');
  return c.type === 'DIRECT' ? text : `${m.sender.name}: ${text}`;
}

export function ConversationList({ activeId }: { activeId?: string }) {
  const { data, error, isLoading } = useConversations();
  return (
    <section aria-label="Danh sách hội thoại" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-brand">Tin nhắn</h1>
        <Link href="/people" className="flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 font-bold text-brand">
          <Search size={20} aria-hidden />
          Tìm người
        </Link>
      </div>
      {error && <ErrorNote>{error instanceof ApiError ? error.message : 'Không tải được danh sách hội thoại.'}</ErrorNote>}
      {isLoading && <p className="text-muted">Đang tải...</p>}
      {data?.length === 0 && <p className="text-muted">Bạn chưa có hội thoại nào. Hãy tìm một người để nhắn tin.</p>}
      <ul className="flex flex-col gap-2">
        {data?.map((c) => (
          <li key={c.id}>
            <Link
              href={`/chat/${c.id}`}
              data-testid="conversation-item"
              aria-current={c.id === activeId ? 'page' : undefined}
              className={`flex min-h-16 items-center gap-3 rounded-lg border bg-surface p-3 ${
                c.id === activeId ? 'border-brand' : 'border-line'
              }`}
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-bold text-brand">{c.title}</span>
                  {c.lastMessage && <span className="shrink-0 text-sm text-muted">{formatShort(c.lastMessage.createdAt)}</span>}
                </span>
                <span className="block truncate text-muted">{preview(c)}</span>
              </span>
              {c.unreadCount > 0 && (
                <span
                  data-testid="unread-badge"
                  aria-label={`${c.unreadCount} tin chưa đọc`}
                  className="flex h-6 min-w-6 items-center justify-center rounded-full bg-accent px-2 text-sm font-bold text-brand"
                >
                  {c.unreadCount > 99 ? '99+' : c.unreadCount}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
