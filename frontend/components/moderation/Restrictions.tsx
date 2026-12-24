'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RESTRICTION_LABELS, type RestrictionDto } from '@utt/shared';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { LoadState } from '@/components/ui/LoadState';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { apiFetch } from '@/lib/api';
import { formatDateTime } from '@/lib/time';
import { restrictionsKey } from './common';

export function Restrictions() {
  const qc = useQueryClient();
  const [lifting, setLifting] = useState<RestrictionDto | null>(null);
  const q = useQuery({
    queryKey: restrictionsKey,
    queryFn: () => apiFetch<{ items: RestrictionDto[] }>('/moderation/restrictions'),
  });
  return (
    <>
      <LoadState compact q={q} label="Đang tải danh sách hạn chế…" message="Không tải được danh sách hạn chế.">
        <Card>
          <RowSkeleton rows={2} />
        </Card>
      </LoadState>
      {q.data?.items.length === 0 && <Card className="p-4 text-muted">Không có ai đang bị hạn chế.</Card>}
      <ul className="flex flex-col gap-2">
        {q.data?.items.map((r) => (
          <Card
            as="li"
            key={r.id}
            data-testid="restriction"
            className="flex flex-wrap items-center justify-between gap-2 p-4"
          >
            <span className="min-w-0 break-words">
              <span className="font-bold">{r.userName}</span>: không được {RESTRICTION_LABELS[r.feature]} đến{' '}
              {formatDateTime(r.until)}
            </span>
            <Button variant="outline" onClick={() => setLifting(r)}>
              Gỡ hạn chế
            </Button>
          </Card>
        ))}
      </ul>
      <ConfirmDialog
        open={lifting !== null}
        title="Gỡ hạn chế?"
        confirmLabel="Gỡ hạn chế"
        errorFallback="Không gỡ được hạn chế."
        onClose={() => setLifting(null)}
        onConfirm={async () => {
          if (!lifting) return;
          await apiFetch(`/moderation/restrictions/${lifting.id}`, { method: 'DELETE' });
          await qc.invalidateQueries({ queryKey: restrictionsKey });
        }}
      >
        <p>
          {lifting?.userName} sẽ {lifting ? RESTRICTION_LABELS[lifting.feature] : ''} lại được ngay và nhận thông báo.
        </p>
      </ConfirmDialog>
    </>
  );
}
