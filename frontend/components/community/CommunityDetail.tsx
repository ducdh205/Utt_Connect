'use client';

import { useQuery } from '@tanstack/react-query';
import { COMMUNITY_KIND_LABELS, type CommunityPostDto } from '@utt/shared';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { LoadState } from '@/components/ui/LoadState';
import { CardSkeleton } from '@/components/ui/Skeleton';
import { apiFetch } from '@/lib/api';
import { communityKeys, filterUrl, noFilter } from '@/lib/community';
import { formatRelative } from '@/lib/time';
import { CommunityFacts } from './CommunityFacts';

export function CommunityDetail({ id }: { id: string }) {
  const q = useQuery({
    queryKey: communityKeys.one(id),
    queryFn: () => apiFetch<CommunityPostDto>(`/community/posts/${encodeURIComponent(id)}`),
  });
  const p = q.data;
  const back = (
    <Link
      href={p ? filterUrl(noFilter(p.kind)) : '/community'}
      className="flex min-h-11 items-center gap-1.5 self-start font-semibold text-brand"
    >
      <ArrowLeft size={20} aria-hidden />
      Về Cộng đồng
    </Link>
  );
  const state = { q, label: 'Đang tải bài đăng…', message: 'Không tải được bài này.' };
  if (!p)
    return (
      <LoadState {...state} back={back}>
        <CardSkeleton />
      </LoadState>
    );
  return (
    <div className="flex flex-col gap-2">
      {back}
      <LoadState {...state} />
      <Card as="article" className="flex flex-col gap-3 p-4">
        <h1 className="text-2xl font-bold break-words text-brand">{p.title ?? COMMUNITY_KIND_LABELS[p.kind]}</h1>
        <CommunityFacts post={p} />
        <p className="break-words whitespace-pre-wrap text-ink">{p.body}</p>
        <p className="text-sm text-muted">
          <Link href={`/u/${p.author.id}`} className="font-semibold text-brand underline">
            {p.author.name}
          </Link>{' '}
          · {formatRelative(p.createdAt)}
        </p>
      </Card>
    </div>
  );
}
