'use client';

import Link from 'next/link';
import { NotificationList } from '@/components/notifications/NotificationList';

/** Mười thông báo mới nhất, trong bảng mở từ menu trái. */
export function NotificationsPanel({ close }: { close: () => void }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="px-2 pt-1 text-xl font-bold">Thông báo</p>
      <NotificationList onOpen={close} limit={10} />
      <Link
        href="/notifications"
        onClick={close}
        className="flex min-h-11 items-center justify-center rounded-lg font-semibold text-info hover:bg-hover"
      >
        Xem tất cả thông báo
      </Link>
    </div>
  );
}
