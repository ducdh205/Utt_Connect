'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { RestrictionNotice } from '@/components/settings/RestrictionNotice';
import { SECTIONS } from '@/components/settings/sections';
import { SettingsNav } from '@/components/settings/SettingsNav';
import { LogoutButton } from '@/components/shell/LogoutButton';
import { SlideIn } from '@/components/ui/SlideIn';

/**
 * Từ 1024px: danh sách mục bên trái, mục đang mở bên phải, /settings mở sẵn Tài khoản. Dưới đó chỉ hiện một bên:
 * /settings là danh sách, mỗi mục một trang có nút về.
 */
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const home = pathname === '/settings';
  const index = home ? 0 : SECTIONS.findIndex((s) => pathname === `/settings/${s.slug}`);
  // Trang nào cũng chỉ có một tiêu đề cấp 1: tên của trang đang mở.
  const [ListTitle, Title] = home ? (['h1', 'h2'] as const) : (['h2', 'h1'] as const);
  return (
    <div className="mx-auto max-w-[680px] lg:grid lg:max-w-none lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start lg:gap-6">
      <div className={`flex-col gap-4 ${home ? 'flex' : 'hidden lg:flex'}`}>
        <ListTitle className="text-2xl font-bold text-brand">Cài đặt</ListTitle>
        {/* Máy tính mở sẵn Tài khoản, khung này đã nằm ở đó. */}
        <div className="empty:hidden lg:hidden">
          <RestrictionNotice />
        </div>
        <SettingsNav open={SECTIONS[index]?.slug} />
        <LogoutButton variant="outline" className="bg-surface" />
      </div>
      <div className={`min-w-0 flex-col gap-4 ${home ? 'hidden lg:flex' : 'flex'}`}>
        {index >= 0 && (
          <div>
            <Link
              href="/settings"
              className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-brand lg:hidden"
            >
              <ArrowLeft size={20} aria-hidden />
              Về Cài đặt
            </Link>
            <Title className="text-2xl font-bold text-brand">{SECTIONS[index].label}</Title>
          </div>
        )}
        <SlideIn id={pathname} index={index}>
          {children}
        </SlideIn>
      </div>
    </div>
  );
}
