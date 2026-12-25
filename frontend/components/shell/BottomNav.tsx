'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRef } from 'react';
import { useUnreadChats } from '@/lib/chat';
import { useSlider } from '@/lib/slider';
import { CountBadge, ON_ICON, unreadLabel } from './CountBadge';
import { NAV_ITEMS, isActive, useNavTarget } from './nav-items';

export function BottomNav() {
  // Trong một cuộc trò chuyện (điện thoại): nhường chỗ cho ô nhập tin, như Messenger/Zalo. Nút quay lại ở đầu hội thoại.
  return /^\/chat\/[^/]+/.test(usePathname()) ? null : <Bar />;
}

function Bar() {
  const [target, go] = useNavTarget();
  const unreadChats = useUnreadChats();
  const list = useRef<HTMLDivElement>(null);
  // Trang không có trên thanh này (Hội nhóm, Cài đặt…) thì không viên nào hiện.
  const pill = useSlider(list, target);
  return (
    <nav
      data-testid="bottom-nav"
      aria-label="Điều hướng chính"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <div ref={list} className="relative">
        <span
          aria-hidden
          style={pill}
          className="absolute top-[5px] left-0 grid place-items-center transition-transform duration-[480ms] ease-(--spring)"
        >
          <span data-testid="nav-pill" className="h-[32px] w-[54px] rounded-2xl bg-brand-soft" />
        </span>
        <ul className="flex">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const n = href === '/chat' ? unreadChats : 0;
            return (
              <li key={href} className="min-w-0 flex-1">
                <Link
                  href={href}
                  onNavigate={() => go(href)}
                  aria-label={unreadLabel(label, n)}
                  aria-current={isActive(target, href) ? 'page' : undefined}
                  className="relative flex min-h-[60px] flex-col items-center gap-[4px] pt-[10px] text-[min(0.75rem,4vw)] font-semibold whitespace-nowrap text-muted transition-colors aria-[current=page]:font-bold aria-[current=page]:text-brand aria-[current=page]:[&_svg]:fill-brand/20"
                >
                  <Icon size={22} aria-hidden />
                  {label}
                  <CountBadge n={n} className={`${ON_ICON} top-[2px] left-1/2 ml-[4px]`} />
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
