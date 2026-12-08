'use client';

import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';

export default function PendingPage() {
  const router = useRouter();
  async function logout() {
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => undefined);
    router.replace('/login');
  }
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4">
      <h2 className="text-xl font-bold text-brand">Tài khoản đang chờ duyệt</h2>
      <p>
        Bạn đã đăng nhập thành công nhưng chưa có tên trong danh sách của nhà trường. Quản trị viên sẽ duyệt tài khoản
        của bạn, hãy quay lại sau.
      </p>
      <button
        type="button"
        onClick={logout}
        className="flex min-h-11 w-full items-center justify-center rounded-lg bg-accent px-4 text-base font-bold text-brand"
      >
        Đăng xuất
      </button>
    </section>
  );
}
