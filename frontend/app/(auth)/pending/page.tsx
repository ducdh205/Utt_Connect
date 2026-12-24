'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { apiFetch } from '@/lib/api';
import { logout } from '@/lib/session';

export default function PendingPage() {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    // Đã được duyệt trong lúc chờ: vào thẳng trang chính.
    apiFetch<{ status: string }>('/me')
      .then((me) => {
        if (me.status === 'ACTIVE') router.replace('/');
      })
      .catch(() => undefined);
  }, [router]);
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-2xl font-extrabold text-ink">Tài khoản đang chờ duyệt</h2>
      <p>
        Bạn đã đăng nhập thành công nhưng chưa có tên trong danh sách của nhà trường. Quản trị viên sẽ duyệt tài khoản
        của bạn, hãy quay lại sau.
      </p>
      <Button
        variant="outline"
        className="min-h-13 text-[1.0625rem]"
        busy={leaving}
        busyLabel="Đang đăng xuất…"
        onClick={() => {
          setLeaving(true);
          void logout();
        }}
      >
        Đăng xuất
      </Button>
    </section>
  );
}
