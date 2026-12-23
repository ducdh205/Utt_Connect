'use client';

/* eslint-disable @next/next/no-img-element */
import { useQueryClient } from '@tanstack/react-query';
import { GROUP_VISIBILITY_LABELS, type SocialGroupDto } from '@utt/shared';
import { EyeOff, Globe, Lock, LogOut, UserPlus, Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ImageButton } from '@/components/profile/ImageButton';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { canInvite, forgetGroup, refreshGroup, refreshGroupInfo } from '@/lib/groups';
import { InviteDialog } from './InviteDialog';

const VISIBILITY_ICONS = { PUBLIC: Globe, PRIVATE: Lock, SECRET: EyeOff };
const primary =
  'flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 font-bold text-on-accent disabled:opacity-50';
const plain = 'flex min-h-11 items-center gap-2 rounded-lg bg-hover px-4 font-semibold text-ink disabled:opacity-50';

/** Ảnh bìa, tên, số thành viên và các nút vào, rời, mời. `children` là hàng thẻ. */
export function GroupHeader({
  group: g,
  onPickLeader,
  onDisband,
  onManage,
  children,
}: {
  group: SocialGroupDto;
  /** Trưởng nhóm muốn rời: mở danh sách thành viên để chọn người thay. */
  onPickLeader: () => void;
  /** Trưởng nhóm muốn rời mà không còn ai để chuyển quyền: mở hộp giải tán. */
  onDisband: () => void;
  onManage: () => void;
  children?: React.ReactNode;
}) {
  const qc = useQueryClient();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const leader = g.myRole === 'LEADER';
  const waiting = g.pendingMembers + g.pendingPosts;
  const Icon = VISIBILITY_ICONS[g.visibility];

  /** Rời nhóm, hủy yêu cầu hoặc từ chối lời mời; nhóm ẩn thì từ đây không mở được nữa. */
  async function leave() {
    await apiFetch(`/groups/${g.id}/join`, { method: 'DELETE', body: JSON.stringify({ status: g.myStatus }) });
    if (g.visibility === 'SECRET') router.replace('/groups?tab=mine');
    await forgetGroup(qc, g.id);
  }

  async function run(work: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(errorMessage(e, 'Không thực hiện được. Hãy thử lại.'));
      // Lỗi thường là do trang đã cũ (vừa được duyệt, vừa bị cấm): tải lại để các nút đúng.
      await refreshGroupInfo(qc, g.id);
    } finally {
      setBusy(false);
    }
  }

  const join = () =>
    run(async () => {
      await apiFetch(`/groups/${g.id}/join`, { method: 'POST' });
      void qc.resetQueries({ queryKey: ['feed'] });
      await refreshGroup(qc, g.id);
    });

  return (
    <Card as="section">
      <div className="relative">
        <div className="flex aspect-[5/2] max-h-60 w-full items-center justify-center overflow-hidden rounded-t-lg bg-linear-to-br from-av1 to-av3 text-white">
          {g.coverUrl ? (
            <img src={g.coverUrl} alt="Ảnh bìa" className="h-full w-full object-cover" />
          ) : (
            <Users size={56} aria-hidden className="opacity-70" />
          )}
        </div>
        {leader && (
          <ImageButton
            kind="cover"
            label="Đổi ảnh bìa"
            save={async (coverId) => {
              await apiFetch(`/groups/${g.id}`, { method: 'PATCH', body: JSON.stringify({ coverId }) });
              await refreshGroup(qc, g.id);
            }}
            onError={setError}
            className="absolute right-3 bottom-3 min-h-11 min-w-11 justify-center"
          />
        )}
      </div>
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold break-words text-ink">{g.name}</h1>
            <p className="flex flex-wrap items-center gap-x-1 text-muted">
              <Icon size={16} aria-hidden />
              {GROUP_VISIBILITY_LABELS[g.visibility]} · {g.memberCount} thành viên
            </p>
          </div>
          <SafetyMenu
            className="-mt-1 -mr-2 shrink-0"
            targetType="GROUP"
            targetId={g.id}
            noun="hội nhóm"
            report={!leader}
            actions={
              g.myStatus === 'ACTIVE'
                ? [{ label: 'Rời nhóm', icon: <LogOut size={18} aria-hidden />, onSelect: () => setLeaving(true) }]
                : []
            }
          />
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        {g.myStatus === 'BANNED' && <p className="text-ink">Bạn đã bị cấm vào nhóm này.</p>}
        {g.myStatus === 'INVITED' && <p className="text-ink">Bạn được mời vào nhóm này.</p>}
        {g.myStatus === 'REQUESTED' && <p className="text-ink">Yêu cầu của bạn đang chờ trưởng hoặc phó nhóm duyệt.</p>}
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          {(g.myStatus === null || g.myStatus === 'INVITED') && (
            <button type="button" disabled={busy} onClick={() => void join()} className={primary}>
              <UserPlus size={18} aria-hidden />
              {g.myStatus === null && g.visibility !== 'PUBLIC' ? 'Xin vào nhóm' : 'Vào nhóm'}
            </button>
          )}
          {(g.myStatus === 'INVITED' || g.myStatus === 'REQUESTED') && (
            <button type="button" disabled={busy} onClick={() => void run(leave)} className={plain}>
              {g.myStatus === 'INVITED' ? 'Từ chối' : 'Hủy yêu cầu'}
            </button>
          )}
          {canInvite(g) && (
            <button type="button" onClick={() => setInviting(true)} className={primary}>
              <UserPlus size={18} aria-hidden />
              Mời bạn bè
            </button>
          )}
          {waiting > 0 && (
            <button type="button" onClick={onManage} className={plain}>
              {waiting} việc chờ duyệt
            </button>
          )}
        </div>
      </div>
      {children && <div className="mx-4 border-t border-line">{children}</div>}
      {inviting && (
        <InviteDialog
          group={g}
          onClose={() => {
            setInviting(false);
            void refreshGroup(qc, g.id);
          }}
        />
      )}
      {leader && g.memberCount === 1 ? (
        <ConfirmDialog
          open={leaving}
          title="Bạn đang là trưởng nhóm"
          confirmLabel="Giải tán nhóm"
          errorFallback="Không mở được hộp giải tán."
          onClose={() => setLeaving(false)}
          onConfirm={async () => {
            // Đóng hộp này trước, để hộp giải tán mở sau và giữ con trỏ.
            setLeaving(false);
            onDisband();
          }}
        >
          <p>
            Nhóm chỉ còn mình bạn nên muốn rời thì phải giải tán nhóm. Nếu muốn giữ nhóm, hãy mời thêm người rồi chuyển
            quyền trưởng nhóm cho họ.
          </p>
        </ConfirmDialog>
      ) : leader ? (
        <ConfirmDialog
          open={leaving}
          title="Bạn đang là trưởng nhóm"
          confirmLabel="Chọn trưởng nhóm mới"
          errorFallback="Không mở được danh sách thành viên."
          onClose={() => setLeaving(false)}
          onConfirm={async () => onPickLeader()}
        >
          <p>Hãy chuyển quyền trưởng nhóm cho một thành viên trước khi rời.</p>
        </ConfirmDialog>
      ) : (
        <ConfirmDialog
          open={leaving}
          title="Rời nhóm này?"
          confirmLabel="Rời nhóm"
          errorFallback="Không rời được nhóm."
          onClose={() => setLeaving(false)}
          onConfirm={leave}
        >
          <p>
            Bài bạn đã đăng vẫn ở lại nhóm.
            {g.visibility === 'PRIVATE' && ' Muốn vào lại, bạn phải xin và chờ duyệt.'}
            {g.visibility === 'SECRET' && ' Đây là nhóm ẩn: bạn chỉ vào lại được khi có người mời.'}
          </p>
        </ConfirmDialog>
      )}
    </Card>
  );
}
