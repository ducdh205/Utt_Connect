'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { SHORTCUTS, staffShortcuts } from '@/components/shell/nav-items';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';
import { useMe } from '@/lib/chat';
import { logout } from '@/lib/session';

/** Trang Menu (mục cuối thanh dưới): hồ sơ của mình, lưới lối tắt, cài đặt, đăng xuất. */
export default function MenuPage() {
  const router = useRouter();
  const { data: me } = useMe();
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Menu</h1>
      {me && (
        <Card>
          <Link href={`/u/${me.id}`} className="flex items-center gap-3 p-3">
            <Avatar name={me.name} id={me.id} src={me.avatarUrl} size="lg" />
            <span className="min-w-0">
              <span className="block truncate text-lg font-bold text-ink">{me.name}</span>
              <span className="block text-sm text-muted">Xem trang cá nhân của bạn</span>
            </span>
          </Link>
        </Card>
      )}
      <ul className="grid grid-cols-2 gap-2">
        {[...SHORTCUTS, ...staffShortcuts(me?.role)].map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Card>
              <Link href={href} className="flex min-h-20 flex-col justify-center gap-2 p-3 font-semibold text-ink">
                <Icon size={24} aria-hidden className="text-brand" />
                {label}
              </Link>
            </Card>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={async () => {
          await logout();
          router.replace('/login');
        }}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-hover px-4 font-bold text-ink"
      >
        <LogOut size={20} aria-hidden />
        Đăng xuất
      </button>
    </section>
  );
}
