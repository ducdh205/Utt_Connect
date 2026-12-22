'use client';

import { RosterImport } from '@/components/classes/RosterImport';
import { useMe } from '@/lib/chat';
import { StatTiles } from '@/components/admin/StatTiles';
import { PendingUsers } from '@/components/admin/PendingUsers';
import { UsersManager } from '@/components/admin/UsersManager';
import { AuditLog } from '@/components/admin/AuditLog';

export default function AdminPage() {
  const { data: me, isPending } = useMe();

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Quản trị</h1>
      {isPending ? (
        <p className="text-muted">Đang tải...</p>
      ) : me?.role === 'ADMIN' ? (
        <>
          <StatTiles />
          <PendingUsers />
          <UsersManager />
          <AuditLog />
          <RosterImport />
        </>
      ) : (
        <p role="alert">Chỉ quản trị viên mới được vào trang này.</p>
      )}
    </section>
  );
}
