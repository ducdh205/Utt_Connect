'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useMe } from '@/lib/chat';

/** Tài khoản chờ duyệt (PENDING) mở bất kỳ trang trong khu vực chính đều bị đưa về /pending. API vốn đã trả 403. */
export function PendingGuard() {
  const router = useRouter();
  const { data: me } = useMe();
  useEffect(() => {
    if (me?.status === 'PENDING') router.replace('/pending');
  }, [me?.status, router]);
  return null;
}
