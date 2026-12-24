import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import type { Page, PostDto } from '@utt/shared';

export type PostPages = InfiniteData<Page<PostDto>, string | undefined>;

/** Danh sách bài đang nhớ: bảng tin (theo chủ đề), trang cá nhân, hội nhóm và trang chính thức. */
const LISTS = [['feed'], ['user-posts'], ['group-posts'], ['page-posts']];

function mapItems(qc: QueryClient, change: (items: PostDto[]) => PostDto[]) {
  for (const queryKey of LISTS)
    qc.setQueriesData<PostPages>(
      { queryKey },
      (old) => old && { ...old, pages: old.pages.map((p) => ({ ...p, items: change(p.items) })) },
    );
}

/** Ghi thay đổi của một bài (cảm xúc, nội dung, số bình luận) vào mọi danh sách, để quay lại trang vẫn đúng. */
export function patchPost(qc: QueryClient, id: string, change: (post: PostDto) => PostDto): void {
  mapItems(qc, (items) => items.map((p) => (p.id === id ? change(p) : p)));
}

/** Tải lại danh sách từ trang đầu. Bài đang hiện giữ tới khi có bản mới, nên mất mạng cũng không trống trang. */
export async function reloadPosts(qc: QueryClient, queryKey: unknown[]): Promise<void> {
  qc.setQueriesData<PostPages>(
    { queryKey },
    (old) => old && { pages: old.pages.slice(0, 1), pageParams: old.pageParams.slice(0, 1) },
  );
  await qc.invalidateQueries({ queryKey });
}

/** Bỏ một bài vừa xóa khỏi mọi danh sách. */
export function removePost(qc: QueryClient, id: string): void {
  mapItems(qc, (items) => items.filter((p) => p.id !== id));
}
