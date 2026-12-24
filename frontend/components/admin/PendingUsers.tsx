'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type Page, type PendingUserDto } from '@utt/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { LoadState } from '@/components/ui/LoadState';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { ApiError, apiFetch, errorMessage } from '@/lib/api';
import { intoView } from '@/lib/focus';
import { AdminCard } from './AdminCard';

export function PendingUsers() {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ['admin-pending'],
    queryFn: () => apiFetch<Page<PendingUserDto>>('/admin/pending-users'),
  });

  async function approve(u: PendingUserDto) {
    setError(null);
    setBusyId(u.id);
    try {
      await apiFetch(`/admin/users/${u.id}/approve`, { method: 'POST' });
    } catch (e) {
      setError(errorMessage(e, 'Không duyệt được tài khoản.'));
      // 409: người khác vừa duyệt, vẫn làm mới để dòng đó đi.
      if (!(e instanceof ApiError) || e.status !== 409) return setBusyId(null);
    }
    void qc.invalidateQueries({ queryKey: ['admin-audit'] });
    await qc.invalidateQueries({ queryKey: ['admin-pending'] });
    setBusyId(null);
  }

  return (
    <AdminCard title="Tài khoản chờ duyệt">
      {error && (
        <div ref={intoView} className="scroll-my-24">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
      <LoadState compact q={q} label="Đang tải danh sách chờ duyệt…" message="Không tải được danh sách chờ duyệt.">
        <RowSkeleton rows={1} />
      </LoadState>
      {q.data?.items.length === 0 && <p className="text-muted">Không có tài khoản nào chờ duyệt.</p>}
      <ul className="flex flex-col">
        {q.data?.items.map((u) => (
          <li
            key={u.id}
            data-testid="pending-user"
            className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-1 first:border-t-0"
          >
            <span className="min-w-0 flex-1 basis-40 py-1">
              <span className="block truncate font-bold">{u.name}</span>
              <span className="block truncate text-sm text-muted">{u.email}</span>
            </span>
            <Button
              busy={busyId === u.id}
              busyLabel=""
              disabled={!!busyId}
              aria-label={`Duyệt ${u.name}`}
              onClick={() => void approve(u)}
            >
              Duyệt
            </Button>
          </li>
        ))}
      </ul>
    </AdminCard>
  );
}
