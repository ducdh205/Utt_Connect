'use client';

import { Star } from 'lucide-react';
import type { DocumentDto } from '@utt/shared';

export function DocumentStars({
  doc,
  onRate,
  busy,
}: {
  doc: DocumentDto;
  /** Bỏ trống: chỉ xem điểm. */
  onRate?: (stars: number) => void;
  busy: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-1" data-testid="doc-rating">
      {onRate && (
        <div role="group" aria-label="Đánh giá tài liệu" className="-ml-2.5 flex flex-wrap">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-disabled={busy}
              aria-label={`Đánh giá ${n} sao`}
              aria-pressed={doc.myStars === n}
              onClick={() => onRate(n)}
              className="flex size-[44px] items-center justify-center aria-disabled:opacity-60"
            >
              <Star size={22} aria-hidden className={`text-brand ${(doc.myStars ?? 0) >= n ? 'fill-brand' : ''}`} />
            </button>
          ))}
        </div>
      )}
      <span className="text-sm text-muted" data-testid="doc-avg">
        {doc.avgStars === null ? 'Chưa có đánh giá' : `${doc.avgStars} sao (${doc.ratingCount})`}
      </span>
    </div>
  );
}
