'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, Search } from 'lucide-react';
import { useNotifications } from '@/lib/notifications';

/** Trong khung tin (<1024px) tiêu đề hội thoại thay cho thanh trên cùng. */
const IN_THREAD = /^\/chat\/[^/]+/;

export function TopBar() {
  const pathname = usePathname();
  const unread = useNotifications().data?.unreadCount ?? 0;
  if (IN_THREAD.test(pathname)) return null;
  return (
    <header
      data-testid="topbar"
      className="sticky top-0 z-20 flex h-14 items-center justify-between bg-brand px-4 text-surface lg:hidden"
    >
      <span className="text-xl font-bold">UTT Connect</span>
      <div className="flex items-center">
        <button type="button" aria-label="Tìm kiếm" className="flex h-11 w-11 items-center justify-center">
          <Search size={22} aria-hidden />
        </button>
        <Link
          href="/notifications"
          aria-label={unread > 0 ? `Thông báo, ${unread} chưa đọc` : 'Thông báo'}
          className="relative flex h-11 w-11 items-center justify-center"
        >
          <Bell size={22} aria-hidden />
          {unread > 0 && (
            <span
              data-testid="bell-badge"
              className="absolute top-1 right-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-xs font-bold text-brand"
            >
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </Link>
      </div>
    </header>
  );
}
