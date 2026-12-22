'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useConversations } from '@/lib/chat';
import { NAV_ITEMS, isActive } from './nav-items';

export function BottomNav() {
  const pathname = usePathname();
  const unreadChats = useConversations().data?.filter((c) => c.unreadCount > 0).length ?? 0;
  // Trong một cuộc trò chuyện (điện thoại): nhường chỗ cho ô nhập tin, như Messenger/Zalo. Nút quay lại ở đầu hội thoại.
  if (/^\/chat\/[^/]+/.test(pathname)) return null;
  return (
    <nav
      data-testid="bottom-nav"
      aria-label="Điều hướng chính"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="flex">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          const badge = href === '/chat' ? unreadChats : 0;
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 border-t-4 text-xs font-medium ${
                  active ? 'border-accent font-bold text-brand' : 'border-transparent text-ink'
                }`}
              >
                <Icon size={22} aria-hidden className={active ? 'text-accent' : undefined} />
                <span>{label}</span>
                {badge > 0 && (
                  <span
                    aria-hidden
                    className="absolute top-1 left-1/2 ml-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-on-accent"
                  >
                    {badge > 9 ? '9+' : badge}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
