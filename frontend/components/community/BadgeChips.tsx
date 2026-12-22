'use client';

import { useQuery } from '@tanstack/react-query';
import { BADGE_LABELS, type BadgesDto } from '@utt/shared';
import { Award } from 'lucide-react';
import { apiFetch } from '@/lib/api';

/** Điểm uy tín và huy hiệu. Huy hiệu luôn có chữ Đồng/Bạc/Vàng, không chỉ dựa vào màu. */
export function BadgeChips({ userId }: { userId: string }) {
  const q = useQuery({
    queryKey: ['badges', userId],
    queryFn: () => apiFetch<BadgesDto>(`/community/users/${encodeURIComponent(userId)}/badges`),
  });
  if (!q.data) return null;
  return (
    <div data-testid="badges" className="flex flex-wrap items-center gap-2">
      <span className="text-sm font-medium">Điểm uy tín: {q.data.points}</span>
      {q.data.badges.map((b) => (
        <span
          key={b}
          data-testid="badge"
          className="flex min-h-8 items-center gap-1 rounded-full border border-brand bg-surface px-3 text-sm font-bold text-brand"
        >
          <Award size={16} aria-hidden className="text-accent" />
          Huy hiệu {BADGE_LABELS[b]}
        </span>
      ))}
    </div>
  );
}
