'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { SocialGroupDto, SocialGroupMemberDto } from '@utt/shared';
import { useState } from 'react';
import { PostList } from '@/components/feed/PostList';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { groupPostsKey, refreshGroup } from '@/lib/groups';
import { MemberConfirmDialog } from './MemberConfirmDialog';
import { MemberList } from './MemberList';

/** Việc của trưởng và phó nhóm: yêu cầu vào, bài chờ duyệt, lời mời, người bị cấm; trưởng nhóm có thêm cài đặt. */
export function GroupManage({
  group,
  onEdit,
  onDisband,
}: {
  group: SocialGroupDto;
  onEdit: () => void;
  onDisband: () => void;
}) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [banning, setBanning] = useState<SocialGroupMemberDto | null>(null);

  async function act(m: SocialGroupMemberDto, approve: boolean) {
    setBusy(`${m.user.id} ${approve}`);
    setError(null);
    try {
      const path = `/groups/${group.id}/members/${m.user.id}`;
      await (approve
        ? apiFetch(`${path}/approve`, { method: 'POST' })
        : apiFetch(path, { method: 'DELETE', body: JSON.stringify({ status: m.status }) }));
    } catch (e) {
      setError(errorMessage(e, 'Không thực hiện được. Hãy thử lại.'));
    } finally {
      // Lỗi thường là do người khác vừa xử lý xong: tải lại để thấy đúng.
      await refreshGroup(qc, group.id);
      setBusy(null);
    }
  }

  /** Nút của một người: chỉ có vòng xoay, không chữ "Đang…", để ba nút vừa một hàng ở điện thoại. */
  const actButton = (m: SocialGroupMemberDto, approve: boolean, label: string) => (
    <Button
      variant={approve ? 'primary' : 'quiet'}
      busy={busy === `${m.user.id} ${approve}`}
      busyLabel=""
      disabled={!!busy}
      aria-label={`${label} ${m.user.name}`}
      onClick={() => void act(m, approve)}
    >
      {label}
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      {error && <ErrorNote>{error}</ErrorNote>}
      <Card as="section" className="flex flex-col gap-2 p-4">
        <h2 className="text-lg font-bold text-ink">Yêu cầu vào nhóm</h2>
        <MemberList
          groupId={group.id}
          status="REQUESTED"
          label="Yêu cầu vào nhóm"
          emptyText="Không có yêu cầu nào đang chờ."
          actions={(m) => (
            <>
              {actButton(m, true, 'Duyệt')}
              {actButton(m, false, 'Từ chối')}
              <Button variant="quiet" disabled={!!busy} aria-label={`Cấm ${m.user.name}`} onClick={() => setBanning(m)}>
                Cấm
              </Button>
            </>
          )}
        />
      </Card>
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-bold text-ink">Bài chờ duyệt</h2>
        <PostList
          queryKey={[...groupPostsKey(group.id), 'pending']}
          path={`/groups/${group.id}/posts/pending`}
          inGroup
          review
        />
        {group.pendingPosts === 0 && <p className="text-muted">Không có bài nào đang chờ.</p>}
      </section>
      <Card as="section" className="flex flex-col gap-2 p-4">
        <h2 className="text-lg font-bold text-ink">Lời mời đã gửi</h2>
        <MemberList
          groupId={group.id}
          status="INVITED"
          label="Lời mời đã gửi"
          emptyText="Không có lời mời nào chưa trả lời."
          actions={(m) => actButton(m, false, 'Rút lời mời')}
        />
      </Card>
      <Card as="section" className="flex flex-col gap-2 p-4">
        <h2 className="text-lg font-bold text-ink">Người bị cấm</h2>
        <MemberList
          groupId={group.id}
          status="BANNED"
          label="Người bị cấm"
          emptyText="Chưa cấm ai."
          actions={(m) => actButton(m, false, 'Bỏ cấm')}
        />
      </Card>
      {group.myRole === 'LEADER' && (
        <Card as="section" className="flex flex-col gap-3 p-4">
          <h2 className="text-lg font-bold text-ink">Cài đặt nhóm</h2>
          <p className="text-muted">
            {group.approvePosts
              ? 'Bài mới và bản sửa của thành viên phải chờ duyệt.'
              : 'Thành viên đăng bài là hiện ngay.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="quiet" onClick={onEdit}>
              Sửa thông tin nhóm
            </Button>
            <Button variant="outline" onClick={onDisband}>
              Giải tán nhóm
            </Button>
          </div>
        </Card>
      )}
      <MemberConfirmDialog
        group={group}
        asking={banning && { kind: 'ban', member: banning }}
        onClose={() => setBanning(null)}
      />
    </div>
  );
}
