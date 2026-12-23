'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { SocialGroupDto, SocialGroupMemberDto } from '@utt/shared';
import { useState } from 'react';
import { PostList } from '@/components/feed/PostList';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { groupPostsKey, refreshGroup } from '@/lib/groups';
import { MemberConfirmDialog } from './MemberConfirmDialog';
import { MemberList } from './MemberList';

const primary = 'min-h-11 rounded-lg bg-accent px-4 font-bold text-on-accent disabled:opacity-50';
const plain = 'min-h-11 rounded-lg bg-hover px-4 font-semibold text-ink disabled:opacity-50';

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
  const [busy, setBusy] = useState(false);
  const [banning, setBanning] = useState<SocialGroupMemberDto | null>(null);

  async function act(m: SocialGroupMemberDto, approve: boolean) {
    setBusy(true);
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
      setBusy(false);
    }
  }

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
              <button
                type="button"
                disabled={busy}
                aria-label={`Duyệt ${m.user.name}`}
                onClick={() => void act(m, true)}
                className={primary}
              >
                Duyệt
              </button>
              <button
                type="button"
                disabled={busy}
                aria-label={`Từ chối ${m.user.name}`}
                onClick={() => void act(m, false)}
                className={plain}
              >
                Từ chối
              </button>
              <button
                type="button"
                disabled={busy}
                aria-label={`Cấm ${m.user.name}`}
                onClick={() => setBanning(m)}
                className={plain}
              >
                Cấm
              </button>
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
          actions={(m) => (
            <button
              type="button"
              disabled={busy}
              aria-label={`Rút lời mời ${m.user.name}`}
              onClick={() => void act(m, false)}
              className={plain}
            >
              Rút lời mời
            </button>
          )}
        />
      </Card>
      <Card as="section" className="flex flex-col gap-2 p-4">
        <h2 className="text-lg font-bold text-ink">Người bị cấm</h2>
        <MemberList
          groupId={group.id}
          status="BANNED"
          label="Người bị cấm"
          emptyText="Chưa cấm ai."
          actions={(m) => (
            <button
              type="button"
              disabled={busy}
              aria-label={`Bỏ cấm ${m.user.name}`}
              onClick={() => void act(m, false)}
              className={plain}
            >
              Bỏ cấm
            </button>
          )}
        />
      </Card>
      {group.myRole === 'LEADER' && (
        <Card as="section" className="flex flex-col gap-3 p-4">
          <h2 className="text-lg font-bold text-ink">Cài đặt nhóm</h2>
          <p className="text-muted">
            {group.approvePosts
              ? 'Bài mới và bài sửa lại của thành viên phải chờ duyệt.'
              : 'Thành viên đăng bài là hiện ngay.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onEdit} className={plain}>
              Sửa thông tin nhóm
            </button>
            <button
              type="button"
              onClick={onDisband}
              className="min-h-11 rounded-lg border border-brand px-4 font-bold text-brand"
            >
              Giải tán nhóm
            </button>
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
