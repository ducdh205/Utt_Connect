'use client';

import { isStaff } from '@utt/shared';
import { useMe } from '@/lib/chat';

/** Báo cáo nội dung của người khác; xóa được nội dung của mình, hoặc mọi nội dung nếu là người kiểm duyệt. */
export function useModeration() {
  const me = useMe().data;
  const staff = isStaff(me?.role);
  return {
    mine: (authorId: string) => me?.id === authorId,
    canRemove: (authorId: string) => me?.id === authorId || staff,
  };
}
