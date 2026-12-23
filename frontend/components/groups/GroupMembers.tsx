'use client';

import { useQueryClient } from '@tanstack/react-query';
import { GROUP_ROLE_LABELS, type SocialGroupDto, type SocialGroupMemberDto } from '@utt/shared';
import { Ban, Crown, ShieldCheck, ShieldMinus, UserMinus } from 'lucide-react';
import { useState } from 'react';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { useMe } from '@/lib/chat';
import { isManager, refreshGroup } from '@/lib/groups';
import { formatDate } from '@/lib/time';
import { MemberConfirmDialog, type Asking } from './MemberConfirmDialog';
import { MemberList } from './MemberList';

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
      <MemberConfirmDialog group={group} asking={asking} onClose={() => setAsking(null)} />
    </Card>
  );
}
