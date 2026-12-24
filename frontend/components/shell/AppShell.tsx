'use client';

import { usePathname } from 'next/navigation';
import { ChatDockProvider } from '@/components/chat/ChatDock';
import { QuickChat } from '@/components/chat/QuickChat';
import { SlideIn } from '@/components/ui/SlideIn';
import { useDialogRules } from '@/lib/dialog';
import { BottomNav } from './BottomNav';
import { isActive, navIndex } from './nav-items';
import { RightRail } from './RightRail';
import { SideNav } from './SideNav';
import { TopBar } from './TopBar';

/** Đáy chừa chỗ cho thanh dưới (điện thoại) và nút "Đoạn chat" (máy tính). */
const MAIN_PAD = 'mx-auto px-4 pt-4 pb-24 lg:pt-7';

function mainClass(pathname: string) {
  if (isActive(pathname, '/chat') || pathname.startsWith('/u/')) return '';
  return `${MAIN_PAD} ${pathname === '/market' ? 'max-w-[1100px]' : 'max-w-[680px]'}`;
}

/** Trang có phần tử position: fixed (khung tin, nút "+") thì chỉ mờ vào: trượt sẽ kéo cả phần tử đó đi theo. */
const HAS_FIXED = /^\/(chat|market|community)(\/|$)/;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  useDialogRules();
  return (
    <ChatDockProvider>
      <div className="min-h-dvh bg-canvas lg:flex">
        <SideNav />
        <div className="min-w-0 flex-1">
          <TopBar />
          <div className="flex justify-center gap-6">
            <main className={`w-full min-w-0 ${pathname === '/' ? 'xl:mx-0' : ''} ${mainClass(pathname)}`}>
              <SlideIn id={pathname} index={navIndex(pathname)} fade={HAS_FIXED.test(pathname)}>
                {children}
              </SlideIn>
            </main>
            {pathname === '/' && <RightRail />}
          </div>
        </div>
        <QuickChat />
        <BottomNav />
      </div>
    </ChatDockProvider>
  );
}
