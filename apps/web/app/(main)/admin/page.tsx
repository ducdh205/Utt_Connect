'use client';

import { useEffect, useState } from 'react';
import { RosterImport } from '@/components/classes/RosterImport';
import { apiFetch } from '@/lib/api';

export default function AdminPage() {
  const [role, setRole] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ role: string }>('/me')
      .then((me) => setRole(me.role))
      .catch(() => setRole(''));
  }, []);

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Quản trị</h1>
      {role === null ? (
        <p className="text-muted">Đang tải...</p>
      ) : role === 'ADMIN' ? (
        <RosterImport />
      ) : (
        <p role="alert">Chỉ quản trị viên mới được vào trang này.</p>
      )}
    </section>
  );
}
