'use client';

import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BlockedUserDto } from '@utt/shared';
import { apiFetch } from './api';

export const useBlocks = (staleTime = 0) =>
  useQuery({ queryKey: ['blocks'], queryFn: () => apiFetch<{ items: BlockedUserDto[] }>('/blocks'), staleTime });

/**
 * Mình đang chặn người này. Danh sách chưa tải được thì coi như không. Người bị chặn không được biết nên không có chiều
 * ngược lại. Menu của từng bài, từng bình luận đều hỏi, nên trong 30 giây thì dùng lại danh sách đã có.
 */
export const useIsBlocked = (userId?: string) => !!useBlocks(30_000).data?.items.some((b) => b.userId === userId);

/** Chặn hoặc bỏ chặn một người rồi làm mới mọi thứ đang nhớ. */
export function useSetBlocked() {
  const qc = useQueryClient();
  return async (userId: string, blocked: boolean) => {
    if (blocked) await apiFetch('/blocks', { method: 'POST', body: JSON.stringify({ userId }) });
    else await apiFetch(`/blocks/${userId}`, { method: 'DELETE' });
    refreshAll(qc);
  };
}

/**
 * Hầu như chỗ nào cũng có thể có người đó (bài, bình luận, hỏi đáp, Chợ, tìm kiếm, thông báo…) và chỉ máy chủ biết còn
 * được thấy gì, nên tải lại hết. Trang đang không mở thì bỏ dữ liệu cũ, để quay lại không thoáng thấy. Tin trong đoạn
 * chat không đổi theo việc chặn; tải lại thì mất các tin cũ đã cuộn tới. Danh sách chặn về trước, để trang cá nhân biết
 * là do mình chặn chứ không báo "Không tìm thấy".
 */
function refreshAll(qc: QueryClient) {
  const predicate = ({ queryKey }: { queryKey: readonly unknown[] }) => queryKey[0] !== 'thread';
  qc.removeQueries({ type: 'inactive', predicate });
  void qc.invalidateQueries({ queryKey: ['blocks'] }).then(() => qc.invalidateQueries({ predicate }));
}
