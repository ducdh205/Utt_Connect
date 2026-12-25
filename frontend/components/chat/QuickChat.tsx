'use client';

import { MessageCircle } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CountBadge, ON_ICON, unreadLabel } from '@/components/shell/CountBadge';
import { Popover } from '@/components/ui/Popover';
import { RECENT_CHATS, useConversations, useUnreadChats } from '@/lib/chat';
import { useChatDock } from './ChatDock';
import { ConversationRowBody } from './ConversationRow';

/** Nút nổi góc phải dưới (máy tính): hội thoại gần đây, bấm thì mở cửa sổ chat nổi. */
export function QuickChat() {
  const pathname = usePathname();
  const { data: conversations } = useConversations();
  const unread = useUnreadChats();
  const dock = useChatDock();
  if (pathname === '/chat' || pathname.startsWith('/chat/')) return null;
  return (
    <div className="fixed right-4 bottom-4 z-40 hidden lg:block">
      <Popover
        label={unreadLabel('Đoạn chat', unread)}
        placement="top-end"
        buttonClassName="relative flex h-14 w-14 items-center justify-center rounded-full bg-brand text-on-brand shadow-float transition-transform duration-(--t-press) ease-out active:scale-95"
        button={
          <>
            <MessageCircle size={26} aria-hidden />
            <CountBadge n={unread} className={`${ON_ICON} -top-0.5 -right-0.5`} />
          </>
        }
        panelClassName="w-[360px] p-2"
      >
        {(close) => (
          <div className="flex flex-col gap-1">
            <p className="px-2 pt-1 text-xl font-bold">Đoạn chat</p>
            {conversations?.length === 0 && <p className="px-2 py-4 text-muted">Chưa có hội thoại nào.</p>}
            <ul>
              {conversations?.slice(0, RECENT_CHATS).map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      dock.open(c.id);
                    }}
                    className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-hover"
                  >
                    <ConversationRowBody c={c} compact />
                  </button>
                </li>
              ))}
            </ul>
            <Link
              href="/chat"
              onClick={close}
              className="flex min-h-11 items-center justify-center rounded-lg font-semibold text-info hover:bg-hover"
            >
              Xem tất cả trong Tin nhắn
            </Link>
          </div>
        )}
      </Popover>
    </div>
  );
}
