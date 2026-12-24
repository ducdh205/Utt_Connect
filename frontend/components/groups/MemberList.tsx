'use client';

import type { GroupMemberStatus, SocialGroupMemberDto } from '@utt/shared';
import { LoadState } from '@/components/ui/LoadState';
import { MoreButton } from '@/components/ui/MoreButton';
import { PersonRow } from '@/components/ui/PersonRow';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { useGroupMembers } from '@/lib/groups';

/** Thành viên của nhóm theo trạng thái (đã vào, đang xin, được mời, bị cấm), có tải thêm. */
export function MemberList({
  groupId,
  status,
  label,
  emptyText,
  detail,
  actions,
}: {
  groupId: string;
  status: GroupMemberStatus;
  label: string;
  emptyText: string;
  detail?: (m: SocialGroupMemberDto) => React.ReactNode;
  actions?: (m: SocialGroupMemberDto) => React.ReactNode;
}) {
  const q = useGroupMembers(groupId, status);
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <>
      {!q.isFetchNextPageError && (
        <LoadState compact q={q} label="Đang tải danh sách…" message="Không tải được danh sách.">
          <RowSkeleton rows={2} />
        </LoadState>
      )}
      {q.data && items.length === 0 && <p className="text-muted">{emptyText}</p>}
      {items.length > 0 && (
        <ul aria-label={label} className="flex flex-col divide-y divide-line">
          {items.map((m) => (
            <PersonRow key={m.user.id} testId="group-member" user={m.user} detail={detail?.(m)}>
              {actions?.(m)}
            </PersonRow>
          ))}
        </ul>
      )}
      <MoreButton q={q} message="Không tải thêm được danh sách." />
    </>
  );
}
