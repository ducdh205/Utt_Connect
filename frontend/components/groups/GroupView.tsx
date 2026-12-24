'use client';

import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { isDenied, LoadState } from '@/components/ui/LoadState';
import { CardSkeleton, PostSkeleton } from '@/components/ui/Skeleton';
import { SlideIn } from '@/components/ui/SlideIn';
import { Tabs } from '@/components/ui/Tabs';
import { onAccessDenied } from '@/lib/api';
import { forgetGroup, groupKey, isManager, refreshGroup, refreshGroupInfo, useGroup } from '@/lib/groups';
import { DisbandDialog } from './DisbandDialog';
import { GroupAbout } from './GroupAbout';
import { GroupFormDialog } from './GroupFormDialog';
import { GroupHeader } from './GroupHeader';
import { GroupImages } from './GroupImages';
import { GroupManage } from './GroupManage';
import { GroupMembers } from './GroupMembers';
import { GroupPosts } from './GroupPosts';

export const GroupSkeleton = () => (
  <div className="flex flex-col gap-4">
    <CardSkeleton />
    <PostSkeleton />
  </div>
);

type Tab = 'posts' | 'about' | 'members' | 'images' | 'manage';

/** Trang của một hội nhóm; thẻ đang mở nằm trên địa chỉ (?tab=) để thông báo dẫn thẳng tới. */
export function GroupView({ id }: { id: string }) {
  const qc = useQueryClient();
  const router = useRouter();
  const wanted = useSearchParams().get('tab');
  const [dialog, setDialog] = useState<'edit' | 'disband' | null>(null);
  const q = useGroup(id);
  const group = q.data;

  // Vừa bị mời ra, hoặc nhóm vừa bị giải tán hay ẩn: việc đầu tiên bị từ chối thì xem lại nhóm để trang chuyển sang màn
  // đúng. Đang tải nhóm thì thôi, vì chính lần tải đó có thể là việc bị từ chối (gọi lại sẽ lặp mãi).
  useEffect(
    () =>
      onAccessDenied(() => {
        if (!qc.isFetching({ queryKey: groupKey(id) })) void refreshGroupInfo(qc, id);
      }),
    [qc, id],
  );

  // Lỗi mạng khi tải lại thì giữ trang đang xem; nhóm không còn (hoặc không còn quyền) thì báo ngay.
  if (!group || isDenied(q.error))
    return (
      <LoadState
        q={{ ...q, data: undefined }}
        label="Đang tải nhóm…"
        message="Không tải được nhóm."
        back={
          <Link href="/groups" className="flex min-h-11 items-center font-semibold text-info hover:underline">
            Về trang Hội nhóm
          </Link>
        }
      >
        <GroupSkeleton />
      </LoadState>
    );

  const waiting = group.pendingMembers + group.pendingPosts;
  const items: { value: Tab; label: string }[] = [
    { value: 'posts', label: 'Bài viết' },
    { value: 'about', label: 'Giới thiệu' },
    { value: 'members', label: 'Thành viên' },
    { value: 'images', label: 'Ảnh' },
    ...(isManager(group) ? [{ value: 'manage' as const, label: waiting ? `Quản lý (${waiting})` : 'Quản lý' }] : []),
  ];
  const tab = items.find((t) => t.value === wanted)?.value ?? 'posts';
  // Chỉ đổi địa chỉ, không hỏi máy chủ như router.replace, nên mạng chậm vẫn đổi thẻ ngay.
  const go = (t: Tab) => window.history.replaceState(null, '', `/groups/${id}${t === 'posts' ? '' : `?tab=${t}`}`);

  return (
    <div className="flex flex-col gap-4">
      <GroupHeader
        group={group}
        onPickLeader={() => go('members')}
        onDisband={() => setDialog('disband')}
        onManage={() => go('manage')}
      >
        {group.canViewContent && <Tabs<Tab> label="Mục trong nhóm" value={tab} onChange={go} items={items} />}
      </GroupHeader>
      {!group.canViewContent ? (
        <>
          {group.myStatus !== 'BANNED' && <p className="text-muted">Vào nhóm để xem bài viết, ảnh và thành viên.</p>}
          <GroupAbout group={group} />
        </>
      ) : (
        <SlideIn id={tab} index={items.findIndex((t) => t.value === tab)}>
          {tab === 'about' ? (
            <GroupAbout group={group} />
          ) : tab === 'members' ? (
            <GroupMembers group={group} />
          ) : tab === 'images' ? (
            <GroupImages groupId={id} />
          ) : tab === 'manage' ? (
            <GroupManage group={group} onEdit={() => setDialog('edit')} onDisband={() => setDialog('disband')} />
          ) : (
            <GroupPosts group={group} />
          )}
        </SlideIn>
      )}
      {dialog === 'edit' && (
        <GroupFormDialog group={group} onClose={() => setDialog(null)} onSaved={() => void refreshGroup(qc, id)} />
      )}
      {dialog === 'disband' && (
        <DisbandDialog
          group={group}
          onClose={() => setDialog(null)}
          onDone={() => {
            router.replace('/groups');
            void forgetGroup(qc, id);
          }}
        />
      )}
    </div>
  );
}
