import { useInfiniteQuery, useQuery, type QueryClient } from '@tanstack/react-query';
import type { GroupMemberStatus, Page, SocialGroupDto, SocialGroupMemberDto } from '@utt/shared';
import { apiFetch } from './api';

export const groupKey = (id: string) => ['group', id] as const;
export const groupPostsKey = (id: string) => ['group-posts', id] as const;
export const groupImagesKey = (id: string) => ['group-images', id] as const;
const groupMembersKey = (id: string) => ['group-members', id] as const;
/** Mọi danh sách nhóm: Khám phá, Nhóm của tôi. */
export const groupListsKey = ['groups'] as const;

export const isManager = (g: SocialGroupDto): boolean => g.myRole === 'LEADER' || g.myRole === 'DEPUTY';

/** Nhóm công khai thì thành viên nào cũng mời được; nhóm riêng tư và ẩn chỉ trưởng, phó nhóm. */
export const canInvite = (g: SocialGroupDto): boolean =>
  isManager(g) || (g.visibility === 'PUBLIC' && g.myStatus === 'ACTIVE');

export const useGroup = (id: string) =>
  useQuery({ queryKey: groupKey(id), queryFn: () => apiFetch<SocialGroupDto>(`/groups/${encodeURIComponent(id)}`) });

export const useMyGroups = () =>
  useQuery({
    queryKey: [...groupListsKey, 'mine'],
    queryFn: () => apiFetch<{ items: SocialGroupDto[] }>('/groups/mine'),
  });

export const useDiscoverGroups = (q: string) =>
  useInfiniteQuery({
    queryKey: [...groupListsKey, 'discover', q],
    initialPageParam: '',
    queryFn: ({ pageParam }) =>
      apiFetch<Page<SocialGroupDto>>(`/groups?limit=20&q=${encodeURIComponent(q)}${cursorParam(pageParam)}`),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

export const useGroupMembers = (id: string, status: GroupMemberStatus) =>
  useInfiniteQuery({
    queryKey: [...groupMembersKey(id), status],
    initialPageParam: '',
    queryFn: ({ pageParam }) =>
      apiFetch<Page<SocialGroupMemberDto>>(`/groups/${id}/members?status=${status}&limit=30${cursorParam(pageParam)}`),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

export const cursorParam = (cursor: string) => (cursor ? `&cursor=${encodeURIComponent(cursor)}` : '');

/** Tải lại thông tin nhóm (số thành viên, số việc chờ duyệt), không đụng tới các danh sách đang mở. */
export async function refreshGroupInfo(qc: QueryClient, id: string): Promise<void> {
  await Promise.all([
    qc.invalidateQueries({ queryKey: groupKey(id) }),
    qc.invalidateQueries({ queryKey: groupListsKey }),
  ]);
}

/** Tải lại mọi thứ của một nhóm sau khi có thay đổi (thành viên, bài, cài đặt). */
export async function refreshGroup(qc: QueryClient, id: string): Promise<void> {
  // Thông tin nhóm trước: mất quyền xem thì các danh sách bên dưới tự gỡ khỏi trang, không gọi lại để rồi bị từ chối.
  await refreshGroupInfo(qc, id);
  await Promise.all(contentKeys(id).map((queryKey) => qc.invalidateQueries({ queryKey })));
}

/** Rời nhóm: bỏ nội dung nhóm khỏi bộ nhớ của trang, vì có thể không còn quyền xem; bảng tin tải lại từ đầu. */
export async function forgetGroup(qc: QueryClient, id: string): Promise<void> {
  await qc.invalidateQueries({ queryKey: groupKey(id) });
  for (const queryKey of contentKeys(id)) void qc.resetQueries({ queryKey });
  void qc.invalidateQueries({ queryKey: groupListsKey });
  void qc.resetQueries({ queryKey: ['feed'] });
}

const contentKeys = (id: string) => [groupPostsKey(id), groupMembersKey(id), groupImagesKey(id)];
