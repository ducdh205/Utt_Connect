'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import type { CommunityPostDto, Page } from '@utt/shared';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { LoadError } from '@/components/ui/LoadError';
import { Loading } from '@/components/ui/Loading';
import { LoadState } from '@/components/ui/LoadState';
import { apiFetch } from '@/lib/api';
import { communityKeys, restoreScroll } from '@/lib/community';
import { cursorParam } from '@/lib/groups';
import { CommunityCard, CommunitySkeletons } from './CommunityCard';

/** Danh sách bài lấy từ `path` (đã có tham số), tải thêm khi cuộn tới cuối. */
export function CommunityList({
  path,
  empty,
  showKind = false,
}: {
  path: string;
  empty: React.ReactNode;
  showKind?: boolean;
}) {
  const sentinel = useRef<HTMLDivElement>(null);
  const q = useInfiniteQuery({
    queryKey: communityKeys.list(path),
    initialPageParam: '',
    queryFn: ({ pageParam }) => apiFetch<Page<CommunityPostDto>>(`${path}${cursorParam(pageParam)}`),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = q;
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];

  const shown = items.length > 0;
  useLayoutEffect(() => {
    if (shown) restoreScroll();
  }, [shown]);

  useEffect(() => {
    const el = sentinel.current;
    // Vừa lỗi thì chờ người dùng bấm "Thử lại", không tự gọi lại liên tục.
    if (!el || !hasNextPage || isFetchNextPageError) return;
    const io = new IntersectionObserver(
      (e) => e.some((x) => x.isIntersecting) && !isFetchingNextPage && void fetchNextPage(),
      { rootMargin: '300px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage, items.length]);

  return (
    <>
      {!isFetchNextPageError && (
        <LoadState q={q} label="Đang tải bài đăng…" message="Không tải được bài đăng.">
          <CommunitySkeletons />
        </LoadState>
      )}
      {q.data && items.length === 0 && empty}
      <ul data-testid="community-items" className="flex flex-col gap-2">
        {items.map((p) => (
          <CommunityCard key={p.id} post={p} showKind={showKind} />
        ))}
      </ul>
      <div ref={sentinel} aria-hidden className="h-1" />
      {isFetchingNextPage && !isFetchNextPageError && (
        <Loading label="Đang tải thêm bài đăng…">
          <CommunitySkeletons />
        </Loading>
      )}
      {isFetchNextPageError && (
        <LoadError
          compact
          message="Không tải thêm được bài đăng."
          onRetry={() => void fetchNextPage()}
          retrying={isFetchingNextPage}
        />
      )}
    </>
  );
}
