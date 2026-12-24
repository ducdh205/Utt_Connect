'use client';

import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { isStaff, type NewPostCountDto, type Page, type PostDto } from '@utt/shared';
import { useEffect, useRef } from 'react';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadError } from '@/components/ui/LoadError';
import { Loading } from '@/components/ui/Loading';
import { LoadState } from '@/components/ui/LoadState';
import { PostSkeleton } from '@/components/ui/Skeleton';
import { apiFetch } from '@/lib/api';
import { useMe } from '@/lib/chat';
import type { PostPages } from '@/lib/post-cache';
import { NewPostsPill } from './NewPostsPill';
import { PostCard } from './PostCard';

const NEW_POSTS_POLL_MS = 60_000;

const withParam = (path: string, name: string, value: string) =>
  `${path}${path.includes('?') ? '&' : '?'}${name}=${encodeURIComponent(value)}`;

/**
 * Danh sách bài có cuộn vô hạn; dùng cho bảng tin (/feed) và trang cá nhân (/users/:id/posts), hội nhóm.
 * Có `newCountPath` thì danh sách không tự tải lại (bài mới không chen vào lúc đang đọc) mà báo bằng nút nổi.
 */
export function PostList({
  queryKey,
  path,
  newCountPath,
  emptyText,
  emptyHint,
  emptyAction,
  loadingLabel = 'Đang tải bài viết…',
  inGroup,
  review,
}: {
  queryKey: unknown[];
  path: string;
  newCountPath?: string;
  /** Bỏ trống: danh sách phụ (bài ghim, bài của mình chờ duyệt), không có bài hay tải hỏng thì không hiện gì. */
  emptyText?: string;
  emptyHint?: string;
  emptyAction?: React.ReactNode;
  loadingLabel?: string;
  /** Đang ở trang của hội nhóm: bài không cần nhắc lại tên nhóm. */
  inGroup?: boolean;
  /** Danh sách để duyệt: bản sửa đang chờ hiện thay bài đang đăng. */
  review?: boolean;
}) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const sentinel = useRef<HTMLDivElement>(null);

  const loadPage = (cursor?: string) => {
    const first = withParam(path, 'limit', '20');
    return apiFetch<Page<PostDto>>(cursor ? withParam(first, 'cursor', cursor) : first);
  };
  // Có nút báo bài mới thì chỉ tự tải lại khi chưa có bài nào: tải thêm bị lỗi cũng làm danh sách thành "cũ".
  const refetch = newCountPath ? (query: { state: { data?: unknown } }) => !query.state.data : true;
  const q = useInfiniteQuery({
    queryKey,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => loadPage(pageParam),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: newCountPath ? Infinity : 0,
    refetchOnReconnect: refetch,
    refetchOnWindowFocus: refetch,
  });
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = q;
  const posts = q.data?.pages.flatMap((p) => p.items) ?? [];

  const topId = posts[0]?.id;
  const fresh = useQuery({
    queryKey: ['feed-new-count', newCountPath, topId],
    queryFn: () => apiFetch<NewPostCountDto>(topId ? withParam(newCountPath!, 'after', topId) : newCountPath!),
    enabled: !!newCountPath && !!q.data,
    refetchInterval: NEW_POSTS_POLL_MS,
  });

  /** Chỉ thay danh sách khi đã tải được trang đầu; lỗi mạng thì giữ nguyên bài đang đọc. */
  async function showNew() {
    const first = await loadPage();
    await qc.cancelQueries({ queryKey, exact: true });
    qc.setQueryData<PostPages>(queryKey, { pages: [first], pageParams: [undefined] });
    window.scrollTo({ top: 0 });
  }

  useEffect(() => {
    const el = sentinel.current;
    // Vừa lỗi thì chờ người dùng bấm "Thử lại", không tự gọi lại liên tục.
    if (!el || !hasNextPage || isFetchNextPageError) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: '300px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage, posts.length]);

  return (
    <>
      {newCountPath && <NewPostsPill count={fresh.data?.count ?? 0} onShow={showNew} />}
      {(emptyText || review) && !isFetchNextPageError && (
        <LoadState q={q} label={loadingLabel} message="Không tải được bài viết.">
          {emptyText && (
            <>
              <PostSkeleton />
              <PostSkeleton />
            </>
          )}
        </LoadState>
      )}
      {q.data && !hasNextPage && posts.length === 0 && emptyText && (
        <EmptyState title={emptyText} hint={emptyHint} action={emptyAction} />
      )}
      {posts.map((p) => (
        <PostCard
          key={p.id}
          post={p}
          viewerId={me?.id}
          canDelete={!!me && (me.id === p.author.id || isStaff(me.role))}
          inGroup={inGroup}
          review={review}
        />
      ))}
      {hasNextPage && <div ref={sentinel} aria-hidden className="h-1" />}
      {isFetchingNextPage && !isFetchNextPageError && (
        <Loading label="Đang tải thêm bài viết…">
          <PostSkeleton />
        </Loading>
      )}
      {isFetchNextPageError && (
        <LoadError
          compact
          message="Không tải thêm được bài viết."
          onRetry={() => void fetchNextPage()}
          retrying={isFetchingNextPage}
        />
      )}
      {q.isSuccess && !hasNextPage && posts.length > 0 && emptyText && (
        <p className="py-2 text-center text-muted">Bạn đã xem hết bài viết.</p>
      )}
    </>
  );
}
