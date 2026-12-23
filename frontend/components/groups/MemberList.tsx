'use client';

import type { GroupMemberStatus, SocialGroupMemberDto } from '@utt/shared';
import Link from 'next/link';
import { Avatar } from '@/components/ui/Avatar';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { errorMessage } from '@/lib/api';
import { useGroupMembers } from '@/lib/groups';
import { MoreButton } from './MoreButton';

/** Một người trong danh sách; `children` là các nút bên phải. */
export function PersonRow({
  user,
  detail,
  children,
}: {
  user: { id: string; name: string; avatarUrl?: string | null };
  detail?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <li data-testid="group-member" className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
      <Link href={`/u/${user.id}`} className="flex min-h-11 min-w-0 flex-1 basis-40 items-center gap-3">
        <Avatar name={user.name} id={user.id} src={user.avatarUrl} size="md" />
        <span className="min-w-0">
          <span className="block truncate font-semibold text-ink">{user.name}</span>
          {detail && <span className="block text-sm break-words text-muted">{detail}</span>}
        </span>
      </Link>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </li>
  );
}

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
  if (q.isPending) return <RowSkeleton rows={2} />;
  if (q.isError) return <ErrorNote>{errorMessage(q.error, 'Không tải được danh sách.')}</ErrorNote>;
  if (items.length === 0) return <p className="text-muted">{emptyText}</p>;
  return (
    <>
      <ul aria-label={label} className="flex flex-col divide-y divide-line">
        {items.map((m) => (
          <PersonRow key={m.user.id} user={m.user} detail={detail?.(m)}>
            {actions?.(m)}
          </PersonRow>
        ))}
      </ul>
      <MoreButton query={q} />
    </>
  );
}
