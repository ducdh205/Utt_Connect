'use client';

import { Bell, Search } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { WordMark } from '@/components/landing/WordMark';
import { useNotifications } from '@/lib/notifications';
import { CountBadge, ON_ICON, unreadLabel } from './CountBadge';

/** Cỡ tính bằng px: chữ hệ thống phóng to thì hai nút vẫn còn chỗ cạnh logo. */
const ROUND = 'relative flex size-[44px] shrink-0 items-center justify-center rounded-full hover:bg-hover';

/** Thanh trên của điện thoại. */
export function TopBar() {
  const pathname = usePathname();
  const unread = useNotifications().data?.unreadCount ?? 0;
  // Trong khung tin, tiêu đề hội thoại thay cho thanh này.
  if (/^\/chat\/[^/]+/.test(pathname)) return null;
  return (
    <header
      data-testid="topbar"
      className="sticky top-0 z-40 flex h-[56px] items-center gap-1 border-b border-line bg-bar pr-2 pl-4 text-on-bar lg:hidden"
    >
      <Link href="/" aria-label="UTT Connect, về bảng tin" className="mr-auto flex min-h-11 items-center">
        <WordMark size="fit" />
      </Link>
      <Link href="/search" aria-label="Tìm kiếm" className={ROUND}>
        <Search size={24} aria-hidden />
      </Link>
      <Link href="/notifications" aria-label={unreadLabel('Thông báo', unread)} className={ROUND}>
        <Bell size={24} aria-hidden />
        <CountBadge n={unread} testId="bell-badge" className={`${ON_ICON} -top-[3px] left-[20px]`} />
      </Link>
    </header>
  );
}
