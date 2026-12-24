import { COMMUNITY_KIND_LABELS, type CommunityPostDto } from '@utt/shared';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { rememberList } from '@/lib/community';
import { formatRelative } from '@/lib/time';
import { CommunityFacts } from './CommunityFacts';

/** Thẻ một bài trong danh sách, bấm thì mở trang chi tiết. `showKind`: danh sách gom nhiều mục thì ghi tên mục. */
export function CommunityCard({ post: p, showKind }: { post: CommunityPostDto; showKind: boolean }) {
  const tags = [showKind && COMMUNITY_KIND_LABELS[p.kind], p.doneAt && 'Đã xong'].filter(Boolean);
  return (
    <li>
      <Link
        href={`/community/${p.id}`}
        onClick={() => rememberList(p.id)}
        data-testid="community-item"
        className="flex gap-3 rounded-2xl bg-surface p-3 text-ink"
      >
        {p.photos[0] && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={p.photos[0].url}
            alt=""
            loading="lazy"
            className="size-20 shrink-0 rounded-lg bg-hover object-cover sm:size-24"
          />
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          {tags.length > 0 && <span className="text-sm font-semibold text-muted">{tags.join(' · ')}</span>}
          <span className={p.title ? 'line-clamp-2 font-bold break-words' : 'line-clamp-3 break-words'}>
            {p.title ?? p.body}
          </span>
          <CommunityFacts post={p} />
          <span className="text-sm break-words text-muted">
            {p.author.name} · {formatRelative(p.createdAt)}
          </span>
        </span>
      </Link>
    </li>
  );
}

export const CommunitySkeletons = () => (
  <div aria-hidden className="flex flex-col gap-2">
    {Array.from({ length: 4 }, (_, i) => (
      <Card key={i} className="sheen flex flex-col gap-2.5 p-3">
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-3.5 w-3/5" />
        <Skeleton className="h-3 w-2/5" />
      </Card>
    ))}
  </div>
);
