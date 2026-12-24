'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PollDto } from '@utt/shared';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { Loading } from '@/components/ui/Loading';
import { TextSkeleton } from '@/components/ui/Skeleton';
import { apiFetch, errorMessage } from '@/lib/api';
import { pollKey } from '@/lib/chat';

const CARD =
  'flex w-full max-w-[min(80%,30rem)] min-w-0 flex-col gap-2 rounded-2xl border border-line bg-surface p-3 text-ink';

/** Thẻ bình chọn trong chat: bấm một lựa chọn để bỏ phiếu, bấm lựa chọn khác để đổi phiếu. Kết quả cập nhật qua message:updated. */
export function PollCard({ pollId }: { pollId: string }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const { data: poll, error: loadError } = useQuery({
    queryKey: pollKey(pollId),
    queryFn: () => apiFetch<PollDto>(`/polls/${pollId}`),
    staleTime: 30_000,
  });
  const vote = useMutation({
    mutationFn: (optionIndex: number) =>
      apiFetch<PollDto>(`/polls/${pollId}/vote`, { method: 'POST', body: JSON.stringify({ optionIndex }) }),
    onSuccess: (p) => {
      setError(null);
      qc.setQueryData(pollKey(pollId), p);
    },
    onError: (e) => setError(errorMessage(e, 'Không bỏ phiếu được.')),
  });

  if (loadError) return <ErrorNote>{errorMessage(loadError, 'Không tải được bình chọn.')}</ErrorNote>;
  if (!poll)
    return (
      <div className={CARD}>
        <Loading label="Đang tải bình chọn…">
          <TextSkeleton lines={4} />
        </Loading>
      </div>
    );
  return (
    <div data-bubble data-testid="poll-card" className={CARD}>
      <p className="text-sm font-semibold text-brand">Bình chọn</p>
      <p className="font-bold break-words">{poll.question}</p>
      <ul className="flex flex-col gap-2">
        {poll.options.map((o, i) => {
          const pct = poll.total ? Math.round((o.count / poll.total) * 100) : 0;
          const mine = poll.myVote === i;
          return (
            <li key={i}>
              <button
                type="button"
                aria-pressed={mine}
                disabled={vote.isPending}
                onClick={() => vote.mutate(i)}
                className={`relative flex min-h-11 w-full items-center justify-between gap-2 overflow-hidden rounded-lg border px-3 py-2 text-left ${mine ? 'border-brand font-bold' : 'border-line'}`}
              >
                <span
                  aria-hidden
                  className="absolute inset-0 origin-left bg-brand-soft transition-transform duration-(--t-page)"
                  style={{ transform: `scaleX(${pct / 100})` }}
                />
                <span className="relative flex min-w-0 items-center gap-2 wrap-anywhere">
                  {mine && <Check size={18} aria-hidden className="shrink-0" />}
                  {o.text}
                </span>
                <span className="relative shrink-0 text-sm">
                  {o.count} ({pct}%)
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-muted">{poll.total} phiếu</p>
      {error && <ErrorNote>{error}</ErrorNote>}
    </div>
  );
}
