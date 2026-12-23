'use client';

import { usePathname } from 'next/navigation';
import { ChatDockProvider } from '@/components/chat/ChatDock';
import { useLockClosingDialogs } from '@/lib/dialog';
import { BottomNav } from './BottomNav';
import { LeftRail } from './LeftRail';
import { RightRail } from './RightRail';
import { TopBar } from './TopBar';

type Layout = 'home' | 'full' | 'wide' | 'narrow';

function layoutOf(pathname: string): Layout {
  if (pathname === '/') return 'home';
  if (pathname === '/chat' || pathname.startsWith('/chat/') || pathname.startsWith('/u/')) return 'full';
  if (pathname === '/market') return 'wide';
  return 'narrow';
}

const MAIN_PAD = 'px-4 pt-4 pb-24 lg:pb-8';

export function AppShell({ children }: { children: React.ReactNode }) {
  const layout = layoutOf(usePathname());
  useLockClosingDialogs();
  return (
    <ChatDockProvider>
      <div className="min-h-dvh bg-canvas">
        <TopBar />
        {layout === 'home' ? (
          <div className="mx-auto flex max-w-[1440px] justify-between gap-6 lg:px-4">
            <LeftRail />
            <main className={`mx-auto w-full max-w-[680px] min-w-0 ${MAIN_PAD} lg:px-0`}>{children}</main>
            <RightRail />
          </div>
        ) : layout === 'full' ? (
          <main className="w-full min-w-0">{children}</main>
        ) : (
          <main
            className={`mx-auto w-full min-w-0 ${layout === 'wide' ? 'max-w-[1100px]' : 'max-w-[680px]'} ${MAIN_PAD}`}
          >
            {children}
          </main>
        )}
        <BottomNav />
      </div>
    </ChatDockProvider>
  );
}
