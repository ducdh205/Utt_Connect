'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type Page, type PendingUserDto } from '@utt/shared';
import { useState } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { AdminCard } from './AdminCard';

export function PendingUsers() {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ['admin-pending'],
    queryFn: () => apiFetch<Page<PendingUserDto>>('/admin/pending-users'),
  });

  async function approve(u: PendingUserDto) {
    setError(null);
    try {
      await apiFetch(`/admin/users/${u.id}/approve`, { method: 'POST' });
      await qc.invalidateQueries({ queryKey: ['admin-pending'] });
    } catch (e) {
      setError(errorMessage(e, 'Không duyệt được tài khoản.'));
    }
  }

  return (
    <AdminCard title="Tài khoản chờ duyệt">
      {error && <ErrorNote>{error}</ErrorNote>}
      {q.isSuccess && q.data.items.length === 0 && <p className="text-muted">Không có tài khoản nào chờ duyệt.</p>}
      <ul className="flex flex-col">
        {q.data?.items.map((u) => (
          <li
            key={u.id}
            data-testid="pending-user"
            className="flex items-center justify-between gap-2 border-t border-line first:border-t-0"
          >
            <span className="min-w-0 py-2">
              <span className="block truncate font-bold">{u.name}</span>
              <span className="block truncate text-sm text-muted">{u.email}</span>
            </span>
            <button
              type="button"
              onClick={() => void approve(u)}
              className="min-h-11 shrink-0 rounded-lg bg-accent px-4 font-bold text-on-accent"
            >
              Duyệt
            </button>
          </li>
        ))}
      </ul>
    </AdminCard>
  );
}
