import type { ListingDto } from '@utt/shared';
import Link from 'next/link';
import { formatVnd } from '@/lib/format';
import { formatRelative } from '@/lib/time';

export function ListingCard({ listing: l }: { listing: ListingDto }) {
  return (
    <li>
      <Link href={`/market/${l.id}`} data-testid="listing" className="flex min-h-11 gap-3 rounded-lg border border-line bg-surface p-3 text-ink">
        {l.photos[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={l.photos[0].url} alt="" loading="lazy" className="h-20 w-20 shrink-0 rounded-lg bg-canvas object-cover" />
        ) : (
          <span aria-hidden className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-canvas text-sm text-muted">
            Không ảnh
          </span>
        )}
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="font-bold break-words text-ink">{l.title}</span>
          <span className="text-lg font-bold text-brand">{formatVnd(l.price)}</span>
          <span className="text-sm text-muted">
            {l.category}
            {l.course ? ` · ${l.course.code}` : ''} · {formatRelative(l.createdAt)}
            {l.status === 'SOLD' ? ' · Đã bán' : ''}
          </span>
        </span>
      </Link>
    </li>
  );
}
