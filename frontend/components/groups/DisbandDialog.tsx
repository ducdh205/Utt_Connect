'use client';

import { cleanGroupName, type SocialGroupDto } from '@utt/shared';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { apiFetch } from '@/lib/api';

/** Giải tán là mất hẳn: nói rõ mất gì và bắt gõ lại tên nhóm. */
export function DisbandDialog({
  group,
  onClose,
  onDone,
}: {
  group: SocialGroupDto;
  onClose: () => void;
  onDone: () => void;
}) {
  const [typed, setTyped] = useState('');
  const matched = cleanGroupName(typed) === cleanGroupName(group.name);
  return (
    <ConfirmDialog
      danger
      open
      title="Giải tán nhóm?"
      confirmLabel="Giải tán nhóm"
      confirmDisabled={!matched}
      errorFallback="Không giải tán được nhóm."
      onClose={onClose}
      onConfirm={async () => {
        await apiFetch(`/groups/${group.id}`, { method: 'DELETE', body: JSON.stringify({ name: typed }) });
        onDone();
      }}
    >
      <div className="flex flex-col gap-3">
        <p>
          Nhóm, danh sách {group.memberCount} thành viên và toàn bộ bài viết, bình luận, ảnh trong nhóm sẽ bị xóa hẳn,{' '}
          <strong>không lấy lại được</strong> và không ai xem lại được.
        </p>
        {group.memberCount > 1 && (
          <p>Nếu chỉ muốn thôi quản lý, bạn có thể chuyển quyền trưởng nhóm cho người khác rồi rời nhóm.</p>
        )}
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Gõ lại tên nhóm</span>
          <span className="break-words text-muted select-all">{group.name}</span>
          <input
            aria-label="Gõ lại tên nhóm"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            className="min-h-11 rounded-lg border border-field bg-surface px-3 text-base text-ink"
          />
        </label>
        {typed.trim() && !matched && (
          <p role="status" className="text-sm text-muted">
            Chưa khớp tên nhóm.
          </p>
        )}
      </div>
    </ConfirmDialog>
  );
}
