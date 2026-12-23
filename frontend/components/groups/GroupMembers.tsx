'use client';

import { useQueryClient } from '@tanstack/react-query';
import { GROUP_ROLE_LABELS, type SocialGroupDto, type SocialGroupMemberDto } from '@utt/shared';
import { Ban, Crown, ShieldCheck, ShieldMinus, UserMinus } from 'lucide-react';
import { useState } from 'react';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { useMe } from '@/lib/chat';
import { isManager, refreshGroup } from '@/lib/groups';
import { formatDate } from '@/lib/time';
import { MemberList } from './MemberList';

type Asking = { kind: 'transfer' | 'remove' | 'ban'; member: SocialGroupMemberDto };

const ASK = {
  transfer: {
    title: (name: string) => `Chuyển quyền cho ${name}?`,
    body: 'Người này thành trưởng nhóm, bạn thành phó nhóm. Bạn không tự lấy lại quyền được.',
    confirm: 'Chuyển quyền',
  },
  remove: {
    title: (name: string) => `Mời ${name} ra khỏi nhóm?`,
    body: 'Bài đã đăng vẫn ở lại nhóm. Người này có thể vào lại hoặc xin vào lại.',
    confirm: 'Mời ra',
  },
  ban: {
    title: (name: string) => `Cấm ${name}?`,
    body: 'Người này bị đưa ra khỏi nhóm, không vào lại và không được mời cho tới khi bỏ cấm ở thẻ Quản lý.',
    confirm: 'Cấm',
  },
};

export function GroupMembers({ group }: { group: SocialGroupDto }) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [asking, setAsking] = useState<Asking | null>(null);
  const [error, setError] = useState<string | null>(null);
  const leader = group.myRole === 'LEADER';

  async function setRole(m: SocialGroupMemberDto, role: 'DEPUTY' | 'MEMBER') {
    setError(null);
    try {
      await apiFetch(`/groups/${group.id}/members/${m.user.id}`, { method: 'PATCH', body: JSON.stringify({ role }) });
      await refreshGroup(qc, group.id);
    } catch (e) {
      setError(errorMessage(e, 'Không đổi được vai trò.'));
    }
  }

  async function confirm() {
    if (!asking) return;
    const { kind, member } = asking;
    const base = `/groups/${group.id}`;
    if (kind === 'transfer')
      await apiFetch(`${base}/transfer`, { method: 'POST', body: JSON.stringify({ userId: member.user.id }) });
    if (kind === 'remove') await apiFetch(`${base}/members/${member.user.id}`, { method: 'DELETE' });
    if (kind === 'ban') await apiFetch(`${base}/members/${member.user.id}/ban`, { method: 'POST' });
    await refreshGroup(qc, group.id);
  }

  function actionsFor(m: SocialGroupMemberDto) {
    const outranks = m.role === 'MEMBER' ? isManager(group) : m.role === 'DEPUTY' && leader;
    const ask = (kind: Asking['kind']) => () => setAsking({ kind, member: m });
    return [
      ...(leader
        ? [
            m.role === 'DEPUTY'
              ? {
                  label: 'Bỏ phó nhóm',
                  icon: <ShieldMinus size={18} aria-hidden />,
                  onSelect: () => void setRole(m, 'MEMBER'),
                }
              : {
                  label: 'Phong phó nhóm',
                  icon: <ShieldCheck size={18} aria-hidden />,
                  onSelect: () => void setRole(m, 'DEPUTY'),
                },
            {
              label: 'Chuyển quyền trưởng nhóm',
              icon: <Crown size={18} aria-hidden className="shrink-0" />,
              onSelect: ask('transfer'),
            },
          ]
        : []),
      ...(outranks
        ? [
            { label: 'Mời ra khỏi nhóm', icon: <UserMinus size={18} aria-hidden />, onSelect: ask('remove') },
            { label: 'Cấm vào nhóm', icon: <Ban size={18} aria-hidden />, onSelect: ask('ban') },
          ]
        : []),
    ];
  }

  const text = asking && ASK[asking.kind];
  return (
    <Card as="section" className="flex flex-col gap-2 p-4">
      <h2 className="text-lg font-bold text-ink">Thành viên ({group.memberCount})</h2>
      {error && <ErrorNote>{error}</ErrorNote>}
      <MemberList
        groupId={group.id}
        status="ACTIVE"
        label="Thành viên"
        emptyText="Chưa có thành viên nào."
        detail={(m) => (
          <>
            {m.role === 'MEMBER' ? '' : `${GROUP_ROLE_LABELS[m.role]} · `}
            {m.joinedAt ? `Vào nhóm ${formatDate(m.joinedAt)}` : ''}
          </>
        )}
        actions={(m) =>
          me && m.user.id !== me.id ? (
            <SafetyMenu
              targetType="USER"
              targetId={m.user.id}
              noun={`thành viên ${m.user.name}`}
              actions={actionsFor(m)}
            />
          ) : null
        }
      />
      <ConfirmDialog
        open={asking !== null}
        title={text ? text.title(asking.member.user.name) : ''}
        confirmLabel={text ? text.confirm : ''}
        errorFallback="Không thực hiện được. Hãy thử lại."
        onClose={() => setAsking(null)}
        onConfirm={confirm}
      >
        <p>{text?.body}</p>
      </ConfirmDialog>
    </Card>
  );
}
