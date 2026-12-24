'use client';

import Link from 'next/link';
import { useChatDock } from '@/components/chat/ChatDock';
import { ConversationAvatar } from '@/components/chat/ConversationRow';
import { DeadlineRow } from '@/components/feed/NearestDeadline';
import { RECENT_CHATS, useConversations } from '@/lib/chat';
import { useDeadlines } from '@/lib/deadlines';

/** Cột phải trang chủ (máy tính rộng): hạn nộp sắp tới và người liên hệ gần đây (bấm mở chat nổi). */
export function RightRail() {
  const deadlines = useDeadlines();
  const { data: conversations } = useConversations();
  const dock = useChatDock();
  const upcoming = (deadlines.data ?? []).filter((d) => new Date(d.dueAt).getTime() >= Date.now()).slice(0, 4);
  const contacts = (conversations ?? []).slice(0, RECENT_CHATS);

  return (
    <aside
      aria-label="Bên lề"
      className="sticky top-0 hidden h-dvh w-[300px] shrink-0 overflow-y-auto pt-7 pb-24 xl:block"
    >
      <section className="flex flex-col gap-1 border-b border-line pb-3">
        <div className="flex items-center justify-between px-2">
          <h2 className="font-bold text-ink">Hạn nộp sắp tới</h2>
          <Link href="/calendar" className="flex min-h-11 items-center text-sm text-info underline">
            Xem lịch
          </Link>
        </div>
        {deadlines.data && upcoming.length === 0 && (
          <p className="px-2 text-sm text-muted">Không có hạn nộp nào sắp tới.</p>
        )}
        <ul className="flex flex-col">
          {upcoming.map((d) => (
            <li key={d.id}>
              <DeadlineRow d={d} />
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-1 pt-3">
        <h2 className="px-2 font-bold text-ink">Người liên hệ</h2>
        {conversations?.length === 0 && <p className="px-2 text-sm text-muted">Chưa có hội thoại nào.</p>}
        <ul className="flex flex-col">
          {contacts.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => dock.open(c.id)}
                className="flex min-h-12 w-full items-center gap-3 rounded-lg px-2 text-left hover:bg-hover"
              >
                <ConversationAvatar c={c} size="sm" />
                <span className="min-w-0 flex-1 truncate font-semibold text-ink">{c.title}</span>
                {c.unreadCount > 0 && (
                  <span className="h-3 w-3 shrink-0 rounded-full bg-accent" aria-label="Có tin chưa đọc" />
                )}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}
