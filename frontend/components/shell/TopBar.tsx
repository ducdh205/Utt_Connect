'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useIsDesktop } from '@/lib/media';
import { TOP_TABS, isActive } from './nav-items';
import { SearchBox } from './SearchBox';
import { DesktopActions, MobileActions } from './TopBarActions';

/** Trong khung tin (<1024px) tiêu đề hội thoại thay cho thanh trên cùng. */
const IN_THREAD = /^\/chat\/[^/]+/;

export function TopBar() {
  const pathname = usePathname();
  const desktop = useIsDesktop();
  if (!desktop && IN_THREAD.test(pathname)) return null;
  return (
    <header
      data-testid="topbar"
      className="sticky top-0 z-40 flex h-14 items-center gap-2 bg-bar px-2 text-on-bar shadow-[0_1px_3px_rgb(0_0_0/0.3)] lg:px-4"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <Link href="/" aria-label="UTT Connect, về bảng tin" className="flex items-center gap-2 px-2 lg:px-0">
          <span
            aria-hidden
            className="hidden h-10 w-10 items-center justify-center rounded-full bg-accent text-sm font-black text-on-accent lg:flex"
          >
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
                className={`flex w-20 items-center justify-center border-b-[3px] xl:w-24 ${active ? 'border-accent text-accent' : 'border-transparent text-on-bar hover:bg-on-bar/10'}`}
              >
                <Icon size={26} aria-hidden />
              </Link>
            );
          })}
        </nav>
      )}
      <div className="flex flex-1 items-center justify-end gap-2">
        {desktop ? <DesktopActions /> : <MobileActions />}
      </div>
    </header>
  );
}
