'use client';

import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Denied, LoadState } from '@/components/ui/LoadState';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { useMe } from '@/lib/chat';

/** Trang chỉ dành cho một số vai trò: chưa biết mình là ai thì chờ hoặc mời thử lại, biết rồi mới nói là không được vào. */
export function StaffOnly({
  allow,
  reason,
  children,
}: {
  allow: (role?: string) => boolean;
  reason: string;
  children: React.ReactNode;
}) {
  const q = useMe();
  if (!q.data)
    return (
      <LoadState compact q={q} label="Đang kiểm tra quyền…" message="Không tải được trang này.">
        <Card>
          <RowSkeleton rows={3} />
        </Card>
      </LoadState>
    );
  if (!allow(q.data.role))
    return (
      <Denied
        reason={reason}
        back={
          <Link href="/" className="flex min-h-11 items-center font-semibold text-info hover:underline">
            Về bảng tin
          </Link>
        }
      />
    );
  return children;
}
