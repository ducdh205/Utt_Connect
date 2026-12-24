'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type BlockedUserDto } from '@utt/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { LoadState } from '@/components/ui/LoadState';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { apiFetch, errorMessage } from '@/lib/api';

export function BlockedList() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['blocks'],
    queryFn: () => apiFetch<{ items: BlockedUserDto[] }>('/blocks'),
  });
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function unblock(u: BlockedUserDto) {
    setError(null);
    setBusyId(u.userId);
    try {
      await apiFetch(`/blocks/${u.userId}`, { method: 'DELETE' });
      await qc.invalidateQueries({ queryKey: ['blocks'] });
    } catch (e) {
      setError(errorMessage(e, 'Không bỏ chặn được.'));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card as="section" aria-labelledby="blocked-h" className="flex flex-col gap-2 p-4">
      <h2 id="blocked-h" className="text-lg font-bold text-brand">
        Người đã chặn
      </h2>
      {error && <ErrorNote>{error}</ErrorNote>}
      <LoadState compact q={q} label="Đang tải danh sách chặn…" message="Không tải được danh sách chặn.">
        <RowSkeleton rows={1} />
      </LoadState>
      {q.data?.items.length === 0 && <p className="text-muted">Bạn chưa chặn ai.</p>}
      <ul className="flex flex-col divide-y divide-line">
        {q.data?.items.map((u) => (
          <li
            key={u.userId}
            data-testid="blocked-user"
            className="flex flex-wrap items-center justify-between gap-2 py-2"
          >
            <span className="min-w-0 truncate">{u.name}</span>
            <Button
              variant="quiet"
              busy={busyId === u.userId}
              busyLabel=""
              disabled={!!busyId}
              aria-label={`Bỏ chặn ${u.name}`}
              onClick={() => void unblock(u)}
            >
              Bỏ chặn
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
