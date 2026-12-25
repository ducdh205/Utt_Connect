'use client';

import type { BlockedUserDto } from '@utt/shared';
import { useState } from 'react';
import { ReportDialog } from '@/components/safety/ReportDialog';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { LoadState } from '@/components/ui/LoadState';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { useBlocks, useSetBlocked } from '@/lib/blocks';
import { formatDate } from '@/lib/time';

export function BlockedList() {
  const q = useBlocks();
  return (
    <Card as="section" aria-label="Danh sách người đã chặn" className="flex flex-col gap-2 p-4">
      <LoadState compact q={q} label="Đang tải danh sách chặn…" message="Không tải được danh sách chặn.">
        <RowSkeleton rows={1} />
      </LoadState>
      {q.data?.items.length === 0 && <p className="text-muted">Bạn chưa chặn ai.</p>}
      <ul className="flex flex-col divide-y divide-line">
        {q.data?.items.map((u) => (
          <BlockedRow key={u.userId} user={u} />
        ))}
      </ul>
    </Card>
  );
}

/** Không dẫn tới trang cá nhân như PersonRow, vì trang của người đã chặn không mở được. */
function BlockedRow({ user: u }: { user: BlockedUserDto }) {
  const setBlocked = useSetBlocked();
  const [open, setOpen] = useState<'report' | 'unblock' | null>(null);
  const close = () => setOpen(null);
  return (
    <li data-testid="blocked-user" className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <Avatar name={u.name} id={u.userId} src={u.avatarUrl} />
      <div className="min-w-0 flex-1 basis-40">
        <p className="font-semibold break-words text-ink">{u.name}</p>
        <p className="text-sm text-muted">Chặn ngày {formatDate(u.createdAt)}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="quiet" aria-label={`Báo cáo ${u.name}`} onClick={() => setOpen('report')}>
          Báo cáo
        </Button>
        <Button variant="quiet" aria-label={`Bỏ chặn ${u.name}`} onClick={() => setOpen('unblock')}>
          Bỏ chặn
        </Button>
      </div>
      <ReportDialog open={open === 'report'} targetType="USER" targetId={u.userId} noun={u.name} onClose={close} />
      <ConfirmDialog
        open={open === 'unblock'}
        title={`Bỏ chặn ${u.name}?`}
        confirmLabel="Bỏ chặn"
        errorFallback="Không bỏ chặn được."
        onClose={close}
        onConfirm={() => setBlocked(u.userId, false)}
      >
        <p>Hai bên sẽ lại thấy bài của nhau, trừ khi người đó cũng đang chặn bạn.</p>
      </ConfirmDialog>
    </li>
  );
}
