'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { SocialGroupDto, SocialGroupMemberDto } from '@utt/shared';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { apiFetch } from '@/lib/api';
import { refreshGroup } from '@/lib/groups';

export type Asking = { kind: 'transfer' | 'remove' | 'ban'; member: SocialGroupMemberDto };

const COME_BACK = {
  PUBLIC: 'Người này có thể vào lại.',
  PRIVATE: 'Người này có thể xin vào lại.',
  SECRET: 'Đây là nhóm ẩn: người này chỉ vào lại được khi có người mời.',
};

const ASK = {
  transfer: {
    title: (name: string) => `Chuyển quyền cho ${name}?`,
    body: () => 'Người này thành trưởng nhóm, bạn thành phó nhóm. Bạn không tự lấy lại quyền được.',
    confirm: 'Chuyển quyền',
  },
  remove: {
    title: (name: string) => `Mời ${name} ra khỏi nhóm?`,
    body: (g: SocialGroupDto) => `Bài đã đăng vẫn ở lại nhóm. ${COME_BACK[g.visibility]}`,
    confirm: 'Mời ra',
  },
  ban: {
    title: (name: string) => `Cấm ${name}?`,
    body: (_: SocialGroupDto, m: SocialGroupMemberDto) =>
      `Người này ${m.status === 'ACTIVE' ? 'bị đưa ra khỏi nhóm, ' : ''}không vào được nhóm và không được mời cho tới khi bỏ cấm ở thẻ Quản lý.`,
    confirm: 'Cấm',
  },
};

/** Hỏi lại trước khi chuyển quyền, mời ra hoặc cấm một người. */
export function MemberConfirmDialog({
  group,
  asking,
  onClose,
}: {
  group: SocialGroupDto;
  asking: Asking | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const text = asking && ASK[asking.kind];

  async function confirm() {
    if (!asking) return;
    const { kind, member } = asking;
    const base = `/groups/${group.id}`;
    try {
      if (kind === 'transfer')
        await apiFetch(`${base}/transfer`, { method: 'POST', body: JSON.stringify({ userId: member.user.id }) });
      if (kind === 'remove')
        await apiFetch(`${base}/members/${member.user.id}`, {
          method: 'DELETE',
          body: JSON.stringify({ status: member.status }),
        });
      if (kind === 'ban') await apiFetch(`${base}/members/${member.user.id}/ban`, { method: 'POST' });
    } finally {
      // Lỗi thường là do người khác vừa xử lý xong: danh sách phía sau hộp cũng phải đúng.
      await refreshGroup(qc, group.id);
    }
  }

  return (
    <ConfirmDialog
      open={asking !== null}
      title={text ? text.title(asking.member.user.name) : ''}
      confirmLabel={text ? text.confirm : ''}
      errorFallback="Không thực hiện được. Hãy thử lại."
      onClose={onClose}
      onConfirm={confirm}
    >
      {asking && <p>{ASK[asking.kind].body(group, asking.member)}</p>}
    </ConfirmDialog>
  );
}
