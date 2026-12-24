'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { WordMark } from '@/components/landing/WordMark';
import { Popover } from '@/components/ui/Popover';
import { useMe, useUnreadChats } from '@/lib/chat';
import { useNotifications } from '@/lib/notifications';
import { useSlider } from '@/lib/slider';
import { AccountMenu } from './AccountMenu';
import { CountBadge, unreadLabel } from './CountBadge';
import { SIDE_NAV, isActive, staffShortcuts, useNavTarget } from './nav-items';
import { NotificationsPanel } from './NotificationsPanel';
import { SearchBox } from './SearchBox';

const ROW =
  'relative flex h-12 w-full items-center gap-3.5 rounded-[14px] px-3 text-left font-semibold text-muted transition-[color,scale] hover:bg-hover hover:text-ink active:scale-[.98] aria-[current=page]:bg-transparent aria-[current=page]:font-bold aria-[current=page]:text-brand aria-[current=page]:[&_svg]:fill-brand/20';

/** Menu trái của máy tính. Logo, ô tìm và tài khoản đứng yên, chỉ các mục ở giữa cuộn khi màn hình thấp. */
export function SideNav() {
  const [target, go] = useNavTarget();
  const { data: me } = useMe();
  const unreadChats = useUnreadChats();
  const unread = useNotifications().data?.unreadCount ?? 0;
  const list = useRef<HTMLDivElement>(null);
  const items = [...SIDE_NAV, ...staffShortcuts(me?.role)];
  const pill = useSlider(list, `${target} ${items.length}`);

  useEffect(() => {
    list.current?.querySelector('[aria-current=page]')?.scrollIntoView({ block: 'nearest' });
  }, [target, items.length]);

  return (
    <aside
      data-testid="side-nav"
      className="sticky top-0 z-40 hidden h-dvh w-62 shrink-0 flex-col border-r border-line bg-surface px-3 pt-4 pb-3 lg:flex"
    >
      <Link
        href="/"
        onNavigate={() => go('/')}
        aria-label="UTT Connect, về bảng tin"
        className="flex min-h-11 items-center px-2.5"
      >
        <WordMark />
      </Link>
      <SearchBox />
      <nav aria-label="Điều hướng chính" className="scroll-more -mx-3 my-2 min-h-0 flex-1 overflow-y-auto px-3 py-1">
        <div ref={list} className="relative">
          <span
            aria-hidden
            data-testid="side-pill"
            style={pill}
            className="absolute top-0 left-0 h-12 rounded-[14px] bg-brand-soft transition-transform duration-[480ms] ease-(--spring)"
          />
          <ul className="flex flex-col gap-0.5">
            {items.map(({ href, label, icon: Icon }) => {
              const current = isActive(target, href);
              const n = href === '/chat' ? unreadChats : href === '/notifications' ? unread : 0;
              const face = (
                <>
                  <Icon size={22} aria-hidden className="shrink-0" />
                  <span className="flex-1">{label}</span>
                  <CountBadge n={n} testId={href === '/notifications' ? 'side-bell-badge' : undefined} />
                </>
              );
              return (
                <li key={href}>
                  {href === '/notifications' ? (
                    <Popover
                      label={unreadLabel(label, n)}
                      placement="right"
                      current={current}
                      buttonClassName={ROW}
                      button={face}
                      panelClassName="w-[380px] p-2"
                    >
                      {(close) => <NotificationsPanel close={close} />}
                    </Popover>
                  ) : (
                    <Link
                      href={href}
                      onNavigate={() => go(href)}
                      aria-label={unreadLabel(label, n)}
                      aria-current={current ? 'page' : undefined}
                      className={ROW}
                    >
                      {face}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </nav>
      <AccountMenu />
    </aside>
  );
}
