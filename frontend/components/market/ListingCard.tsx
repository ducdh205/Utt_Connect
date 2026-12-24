import type { ListingDto } from '@utt/shared';
import { ImageOff } from 'lucide-react';
import Link from 'next/link';
import { formatVnd } from '@/lib/format';
import { formatRelative } from '@/lib/time';

/** Thẻ sản phẩm dạng lưới: ảnh vuông, giá đậm, tên, loại · môn · thời gian. */
export function ListingCard({ listing: l }: { listing: ListingDto }) {
  return (
    <li className="min-w-0">
      <Link
        href={`/market/${l.id}`}
        data-testid="listing"
        className="group flex h-full flex-col gap-1 rounded-2xl text-ink"
      >
        <span className="relative block aspect-square overflow-hidden rounded-2xl bg-hover">
          {l.photos[0] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={l.photos[0].url}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover transition-transform group-hover:scale-105"
            />
          ) : (
            <span
              aria-hidden
              className="flex h-full w-full flex-col items-center justify-center gap-1 text-sm text-muted"
            >
              <ImageOff size={28} />
              Không ảnh
            </span>
          )}
          {l.status === 'SOLD' && (
            <span className="absolute top-2 left-2 rounded bg-black/80 px-2 text-sm font-bold text-white">Đã bán</span>
          )}
        </span>
        <span className="text-lg font-bold break-words text-ink">{formatVnd(l.price)}</span>
        <span className="line-clamp-2 break-words text-ink">{l.title}</span>
        <span className="text-sm break-words text-muted">
          {l.category}
          {l.course ? ` · ${l.course.code}` : ''} · {formatRelative(l.createdAt)}
        </span>
      </Link>
    </li>
  );
}
