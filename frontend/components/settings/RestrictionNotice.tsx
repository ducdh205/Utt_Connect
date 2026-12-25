'use client';

import { RESTRICTION_LABELS } from '@utt/shared';
import { TriangleAlert } from 'lucide-react';
import { useId } from 'react';
import { Card } from '@/components/ui/Card';
import { LoadState } from '@/components/ui/LoadState';
import { useRestrictions } from '@/lib/settings';
import { formatDateTime } from '@/lib/time';

/** Đang bị hạn chế thì nói rõ không làm được gì, đến lúc nào; không bị thì không hiện gì. */
export function RestrictionNotice() {
  const id = useId();
  const q = useRestrictions();
  if (!q.data) return <LoadState compact q={q} label="" message="Không kiểm tra được tài khoản có bị hạn chế không." />;
  if (!q.data.items.length) return null;
  return (
    <Card as="section" aria-labelledby={id} className="border-l-4 border-bad p-4">
      <h2 id={id} className="flex items-center gap-2 font-bold text-ink">
        <TriangleAlert size={20} aria-hidden className="shrink-0 text-bad" />
        Tài khoản đang bị hạn chế
      </h2>
      <ul className="mt-1">
        {q.data.items.map((r) => (
          <li key={r.feature}>
            Không được {RESTRICTION_LABELS[r.feature]} đến {formatDateTime(r.until)}.
          </li>
        ))}
      </ul>
    </Card>
  );
}
