'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Avatar } from '@/components/ui/Avatar';
import { useMe } from '@/lib/chat';
import { useNotifications } from '@/lib/notifications';
import { SHORTCUTS, isActive, staffShortcuts } from './nav-items';

/** Cột lối tắt bên trái trang chủ (máy tính rộng): hồ sơ của mình rồi các mục. */
export function LeftRail() {
  const pathname = usePathname();
  const { data: me } = useMe();
  const unread = useNotifications().data?.unreadCount ?? 0;
  return (
    <aside
      data-testid="side-nav"
      className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-[280px] shrink-0 overflow-y-auto py-4 xl:block"
    >
      <nav aria-label="Lối tắt">
        <ul className="flex flex-col">
          {me && (
            <li>
              <Link
                href={`/u/${me.id}`}
                className="flex min-h-12 items-center gap-3 rounded-lg px-2 font-semibold text-ink hover:bg-hover"
              >
                <Avatar name={me.name} id={me.id} src={me.avatarUrl} size="sm" />
                <span className="truncate">{me.name}</span>
              </Link>
            </li>
          )}
          {[...SHORTCUTS, ...staffShortcuts(me?.role)].map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={isActive(pathname, href) ? 'page' : undefined}
                className="flex min-h-12 items-center gap-3 rounded-lg px-2 font-semibold text-ink hover:bg-hover aria-[current=page]:bg-brand-soft"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-on-brand">
                  <Icon size={18} aria-hidden />
                </span>
                <span className="flex-1">{label}</span>
                {href === '/notifications' && unread > 0 && (
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-xs font-bold text-on-accent">
                    {unread}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <p className="mt-4 px-2 text-xs text-muted">
        UTT Connect · Mạng xã hội nội bộ dành cho sinh viên và giảng viên UTT
      </p>
    </aside>
  );
}
