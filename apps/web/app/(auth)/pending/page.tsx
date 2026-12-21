'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { apiFetch } from '@/lib/api';
import { logout as endSession } from '@/lib/session';

export default function PendingPage() {
  const router = useRouter();
  useEffect(() => {
    // Đã được duyệt trong lúc chờ: vào thẳng trang chính.
    apiFetch<{ status: string }>('/me')
      .then((me) => {
        if (me.status === 'ACTIVE') router.replace('/');
      })
      .catch(() => undefined);
  }, [router]);
  async function logout() {
    await endSession();
    router.replace('/login');
  }
  return (
    <section className="flex flex-col gap-4 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-4">
      <h2 className="text-xl font-bold text-brand">Tài khoản đang chờ duyệt</h2>
      <p>
        Bạn đã đăng nhập thành công nhưng chưa có tên trong danh sách của nhà trường. Quản trị viên sẽ duyệt tài khoản
        của bạn, hãy quay lại sau.
      </p>
      <button
        type="button"
        onClick={logout}
        className="flex min-h-11 w-full items-center justify-center rounded-lg bg-accent px-4 text-base font-bold text-on-accent"
      >
        Đăng xuất
      </button>
    </section>
  );
}
