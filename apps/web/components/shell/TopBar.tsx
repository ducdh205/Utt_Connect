'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Bell, LogOut, MessageCircle, Search, Settings } from 'lucide-react';
import { useState } from 'react';
import { useChatDock } from '@/components/chat/ChatDock';
import { ConversationRowBody } from '@/components/chat/ConversationRow';
import { NotificationList } from '@/components/notifications/NotificationList';
import { Avatar } from '@/components/ui/Avatar';
import { Popover } from '@/components/ui/Popover';
import { useConversations, useMe } from '@/lib/chat';
import { useIsDesktop } from '@/lib/media';
import { useNotifications } from '@/lib/notifications';
import { logout } from '@/lib/session';
import { TOP_TABS, isActive, staffShortcuts } from './nav-items';

/** Trong khung tin (<1024px) tiêu đề hội thoại thay cho thanh trên cùng. */
const IN_THREAD = /^\/chat\/[^/]+/;

const roundBtn = 'relative flex h-10 w-10 items-center justify-center rounded-full bg-surface/15 text-surface hover:bg-surface/25';

function CountBadge({ n, testId }: { n: number; testId?: string }) {
  if (n <= 0) return null;
  return (
    <span data-testid={testId} className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-xs font-bold text-brand">
      {n > 99 ? '99+' : n}
    </span>
  );
}

export function TopBar() {
  const pathname = usePathname();
  const desktop = useIsDesktop();
  if (!desktop && IN_THREAD.test(pathname)) return null;
  return (
    <header
      data-testid="topbar"
      className="sticky top-0 z-40 flex h-14 items-center gap-2 bg-brand px-2 text-surface shadow-[0_1px_3px_rgb(0_0_0/0.3)] lg:px-4"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <Link href="/" aria-label="UTT Connect, về bảng tin" className="flex items-center gap-2 px-2 lg:px-0">
          <span aria-hidden className="hidden h-10 w-10 items-center justify-center rounded-full bg-accent text-sm font-black text-brand lg:flex">
            UTT
          </span>
          <span className="text-xl font-bold lg:hidden">UTT Connect</span>
        </Link>
        {desktop && <SearchBox />}
      </div>
      {desktop && (
        <nav aria-label="Điều hướng chính" className="flex h-full items-stretch">
          {TOP_TABS.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-label={label}
                title={label}
                aria-current={active ? 'page' : undefined}
                className={`flex w-24 items-center justify-center border-b-[3px] xl:w-28 ${active ? 'border-accent text-accent' : 'border-transparent text-surface hover:bg-surface/10'}`}
              >
                <Icon size={26} aria-hidden />
              </Link>
            );
          })}
        </nav>
      )}
      <div className="flex flex-1 items-center justify-end gap-2">{desktop ? <DesktopActions /> : <MobileActions />}</div>
    </header>
  );
}

function SearchBox() {
  const router = useRouter();
  const [q, setQ] = useState('');
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        router.push(`/people${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`);
      }}
      className="flex h-10 w-full max-w-60 items-center gap-2 rounded-full bg-surface/15 px-3"
    >
      <Search size={18} aria-hidden className="shrink-0" />
      <input
        type="search"
        aria-label="Tìm trên UTT Connect"
        placeholder="Tìm trên UTT Connect"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="min-w-0 flex-1 bg-transparent text-surface placeholder:text-surface/70 focus:outline-none"
      />
    </form>
  );
}

function MobileActions() {
  const unread = useNotifications().data?.unreadCount ?? 0;
  return (
    <>
      <Link href="/people" aria-label="Tìm người" className={roundBtn}>
        <Search size={20} aria-hidden />
      </Link>
      <Link href="/notifications" aria-label={unread > 0 ? `Thông báo, ${unread} chưa đọc` : 'Thông báo'} className={roundBtn}>
        <Bell size={20} aria-hidden />
        <CountBadge n={unread} testId="bell-badge" />
      </Link>
    </>
  );
}

function DesktopActions() {
  const unread = useNotifications().data?.unreadCount ?? 0;
  const { data: conversations } = useConversations();
  const unreadChats = conversations?.filter((c) => c.unreadCount > 0).length ?? 0;
  const dock = useChatDock();
  const router = useRouter();
  const { data: me } = useMe();

  return (
    <>
      <Popover
        label={unreadChats > 0 ? `Tin nhắn, ${unreadChats} hội thoại chưa đọc` : 'Tin nhắn'}
        buttonClassName={roundBtn}
        button={
          <>
            <MessageCircle size={20} aria-hidden />
            <CountBadge n={unreadChats} />
          </>
        }
        panelClassName="w-[360px] p-2"
      >
        {(close) => (
          <div className="flex flex-col gap-1">
            <p className="px-2 pt-1 text-xl font-bold text-ink">Đoạn chat</p>
            {conversations?.length === 0 && <p className="px-2 py-4 text-muted">Chưa có hội thoại nào.</p>}
            <ul>
              {conversations?.slice(0, 8).map((c) => (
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
            <Link href="/chat" onClick={close} className="min-h-11 rounded-lg p-2 text-center font-semibold text-brand hover:bg-hover">
              Xem tất cả trong Tin nhắn
            </Link>
          </div>
        )}
      </Popover>
      <Popover
        label={unread > 0 ? `Thông báo, ${unread} chưa đọc` : 'Thông báo'}
        buttonClassName={roundBtn}
        button={
          <>
            <Bell size={20} aria-hidden />
            <CountBadge n={unread} testId="bell-badge" />
          </>
        }
        panelClassName="w-[380px] p-2"
      >
        {(close) => (
          <div className="flex flex-col gap-1">
            <p className="px-2 pt-1 text-xl font-bold text-ink">Thông báo</p>
            <NotificationList onOpen={close} limit={10} />
            <Link href="/notifications" onClick={close} className="min-h-11 rounded-lg p-2 text-center font-semibold text-brand hover:bg-hover">
              Xem tất cả thông báo
            </Link>
          </div>
        )}
      </Popover>
      <Popover
        label="Tài khoản của bạn"
        buttonClassName="flex h-10 w-10 items-center justify-center rounded-full"
        button={me ? <Avatar name={me.name} id={me.id} src={me.avatarUrl} size="md" /> : <span className="h-10 w-10 rounded-full bg-surface/15" />}
        panelClassName="w-[320px] p-2"
      >
        {(close) => (
          <div className="flex flex-col gap-1">
            {me && (
              <Link href={`/u/${me.id}`} onClick={close} className="flex items-center gap-3 rounded-lg p-2 shadow-[0_1px_3px_rgb(0_0_0/0.15)] hover:bg-hover">
                <Avatar name={me.name} id={me.id} src={me.avatarUrl} size="md" />
                <span className="min-w-0">
                  <span className="block truncate font-bold text-ink">{me.name}</span>
                  <span className="block text-sm text-muted">Xem trang cá nhân của bạn</span>
                </span>
              </Link>
            )}
            {[...staffShortcuts(me?.role), { href: '/settings', label: 'Cài đặt', icon: Settings }].map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} onClick={close} className="flex min-h-11 items-center gap-3 rounded-lg px-2 font-semibold text-ink hover:bg-hover">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-hover">
                  <Icon size={20} aria-hidden />
                </span>
                {label}
              </Link>
            ))}
            <button
              type="button"
              onClick={async () => {
                close();
                await logout();
                router.replace('/login');
              }}
              className="flex min-h-11 items-center gap-3 rounded-lg px-2 text-left font-semibold text-ink hover:bg-hover"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-hover">
                <LogOut size={20} aria-hidden />
              </span>
              Đăng xuất
            </button>
          </div>
        )}
      </Popover>
    </>
  );
}
