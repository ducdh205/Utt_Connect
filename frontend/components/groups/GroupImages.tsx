'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import type { GroupImageDto, Page } from '@utt/shared';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { ImageGrid } from '@/components/ui/ImageGrid';
import { apiFetch, errorMessage } from '@/lib/api';
import { cursorParam, groupImagesKey } from '@/lib/groups';
import { MoreButton } from './MoreButton';

export function GroupImages({ groupId }: { groupId: string }) {
  const q = useInfiniteQuery({
    queryKey: groupImagesKey(groupId),
    initialPageParam: '',
    queryFn: ({ pageParam }) =>
      apiFetch<Page<GroupImageDto>>(`/groups/${groupId}/images?limit=30${cursorParam(pageParam)}`),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const images = q.data?.pages.flatMap((p) => p.items) ?? [];
  if (q.isPending) return <p className="text-muted">Đang tải...</p>;
  if (q.isError) return <ErrorNote>{errorMessage(q.error, 'Không tải được ảnh.')}</ErrorNote>;
  if (images.length === 0) return <p className="text-muted">Chưa có ảnh nào trong nhóm.</p>;
  return (
    <div className="flex flex-col gap-3">
      <Card className="overflow-hidden">
        <ImageGrid images={images} alt="Ảnh trong nhóm" />
      </Card>
      <MoreButton query={q} />
    </div>
  );
}
