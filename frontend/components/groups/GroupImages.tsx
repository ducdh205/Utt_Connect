'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import type { GroupImageDto, Page } from '@utt/shared';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ImageGrid } from '@/components/ui/ImageGrid';
import { LoadState } from '@/components/ui/LoadState';
import { MoreButton } from '@/components/ui/MoreButton';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch } from '@/lib/api';
import { cursorParam, groupImagesKey } from '@/lib/groups';

export function GroupImages({ groupId }: { groupId: string }) {
  const q = useInfiniteQuery({
    queryKey: groupImagesKey(groupId),
    initialPageParam: '',
    queryFn: ({ pageParam }) =>
      apiFetch<Page<GroupImageDto>>(`/groups/${groupId}/images?limit=30${cursorParam(pageParam)}`),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const images = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <div className="flex flex-col gap-3">
      {!q.isFetchNextPageError && (
        <LoadState q={q} label="Đang tải ảnh…" message="Không tải được ảnh.">
          <Card aria-hidden className="sheen grid grid-cols-2 gap-0.5">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="aspect-square rounded-none" />
            ))}
          </Card>
        </LoadState>
      )}
      {q.data && images.length === 0 && (
        <EmptyState title="Chưa có ảnh nào trong nhóm." hint="Ảnh trong các bài của nhóm sẽ hiện ở đây." />
      )}
      {images.length > 0 && (
        <Card data-testid="group-images" className="overflow-hidden">
          <ImageGrid images={images} alt="Ảnh trong nhóm" />
        </Card>
      )}
      <MoreButton q={q} message="Không tải thêm được ảnh." />
    </div>
  );
}
