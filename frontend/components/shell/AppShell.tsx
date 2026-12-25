'use client';

import { usePathname } from 'next/navigation';
import { ChatDockProvider } from '@/components/chat/ChatDock';
import { QuickChat } from '@/components/chat/QuickChat';
import { Notice } from '@/components/ui/Notice';
import { SlideIn } from '@/components/ui/SlideIn';
import { useDialogRules } from '@/lib/dialog';
import { useKeepFocus } from '@/lib/focus';
import { BottomNav } from './BottomNav';
import { isActive, navIndex } from './nav-items';
import { RightRail } from './RightRail';
import { SideNav } from './SideNav';
import { TopBar } from './TopBar';

/** Đáy chừa chỗ cho thanh dưới (điện thoại) và nút "Đoạn chat" (máy tính). */
const MAIN_PAD = 'mx-auto px-4 pt-4 pb-24 lg:pt-7';

function mainClass(pathname: string) {
  if (isActive(pathname, '/chat') || pathname.startsWith('/u/')) return '';
  return `${MAIN_PAD} ${WIDE.test(pathname) ? 'max-w-[1100px]' : 'max-w-[680px]'}`;
}

/** Trang xếp thẻ thành nhiều cột hoặc có cột bên. */
const WIDE = /^\/(market$|(classes|settings)(\/|$))/;

/**
 * Trang chỉ mờ vào, không trượt: có phần tử position: fixed (khung tin, nút "+") thì trượt sẽ kéo cả phần tử đó đi theo;
 * trang của một lớp và trang cá nhân có bìa tràn viền thì trượt làm trang tràn ngang (và trình duyệt bỏ hiệu ứng bìa nở).
 */
const FADE_ONLY = /^\/((chat|market|community)(\/|$)|(classes|u)\/)/;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  useDialogRules();
  useKeepFocus();
  return (
    <ChatDockProvider>
      <div className="min-h-dvh bg-canvas lg:flex">
        <SideNav />
        <div className="min-w-0 flex-1">
          <TopBar />
          <div className="flex justify-center gap-6">
            <main className={`w-full min-w-0 ${pathname === '/' ? 'xl:mx-0' : ''} ${mainClass(pathname)}`}>
              {/* Các mục Cài đặt chung một khung: danh sách mục đứng yên, app/(main)/settings/layout.tsx tự trượt phần nội dung. */}
              <SlideIn
                id={isActive(pathname, '/settings') ? '/settings' : pathname}
                index={navIndex(pathname)}
                fade={FADE_ONLY.test(pathname)}
              >
                {children}
              </SlideIn>
            </main>
            {pathname === '/' && <RightRail />}
          </div>
        </div>
        <QuickChat />
        <Notice />
        <BottomNav />
      </div>
    </ChatDockProvider>
  );
}
