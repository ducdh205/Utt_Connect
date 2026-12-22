'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RESTRICTION_LABELS, type RestrictionDto } from '@utt/shared';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { restrictionsKey, buttonClass } from './common';

export function Restrictions() {
  const qc = useQueryClient();
  const [lifting, setLifting] = useState<RestrictionDto | null>(null);
  const q = useQuery({
    queryKey: restrictionsKey,
    queryFn: () => apiFetch<{ items: RestrictionDto[] }>('/moderation/restrictions'),
  });
  if (q.isPending) return <p className="text-muted">Đang tải...</p>;
  if (q.isError) return <ErrorNote>{errorMessage(q.error, 'Không tải được danh sách hạn chế.')}</ErrorNote>;
  if (q.data.items.length === 0) return <p className="text-muted">Không có ai đang bị hạn chế.</p>;
  return (
    <>
      <ul className="flex flex-col gap-2">
        {q.data.items.map((r) => (
          <li
            key={r.id}
            data-testid="restriction"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface p-3 shadow-[0_1px_2px_rgb(0_0_0/0.12)]"
          >
            <span>
              <span className="font-bold">{r.userName}</span>: không được {RESTRICTION_LABELS[r.feature]} đến{' '}
              {formatDateTime(r.until)}
            </span>
            <button
              type="button"
              onClick={() => setLifting(r)}
              className={`${buttonClass} border border-brand bg-surface text-brand`}
            >
              Gỡ hạn chế
            </button>
          </li>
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

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}
