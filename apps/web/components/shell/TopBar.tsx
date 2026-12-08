'use client';

import { usePathname } from 'next/navigation';
import { Bell, Search } from 'lucide-react';

/** Trong khung tin (<1024px) tiêu đề hội thoại thay cho thanh trên cùng. */
const IN_THREAD = /^\/chat\/[^/]+/;

export function TopBar() {
  const pathname = usePathname();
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
        <button type="button" aria-label="Thông báo" className="flex h-11 w-11 items-center justify-center">
          <Bell size={22} aria-hidden />
        </button>
      </div>
    </header>
  );
}
