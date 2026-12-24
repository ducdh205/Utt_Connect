'use client';

import { RosterImport } from '@/components/classes/RosterImport';
import { StaffOnly } from '@/components/shell/StaffOnly';
import { StatTiles } from '@/components/admin/StatTiles';
import { PendingUsers } from '@/components/admin/PendingUsers';
import { UsersManager } from '@/components/admin/UsersManager';
import { AuditLog } from '@/components/admin/AuditLog';

export default function AdminPage() {
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Quản trị</h1>
      <StaffOnly allow={(role) => role === 'ADMIN'} reason="Chỉ quản trị viên mới được vào trang này.">
        <StatTiles />
        <PendingUsers />
        <UsersManager />
        <AuditLog />
        <RosterImport />
      </StaffOnly>
    </section>
  );
}
