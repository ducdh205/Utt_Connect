'use client';

import Link from 'next/link';
import { LogoutButton } from '@/components/shell/LogoutButton';
import { SHORTCUTS, staffShortcuts } from '@/components/shell/nav-items';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';
import { LoadState } from '@/components/ui/LoadState';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { useMe } from '@/lib/chat';

/** Trang Menu (mục cuối thanh dưới): hồ sơ của mình, lưới lối tắt, cài đặt, đăng xuất. */
export default function MenuPage() {
  const q = useMe();
  const me = q.data;
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Menu</h1>
      <LoadState compact q={q} label="Đang tải hồ sơ…" message="Không tải được hồ sơ của bạn.">
        <Card>
          <RowSkeleton rows={1} />
        </Card>
      </LoadState>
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
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,8.5rem),1fr))] gap-2">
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
      <LogoutButton variant="quiet" />
    </section>
  );
}
