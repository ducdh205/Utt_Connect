'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PollDto } from '@utt/shared';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { ApiError, apiFetch } from '@/lib/api';
import { pollKey } from '@/lib/chat';

/** Thẻ bình chọn trong chat: bấm một lựa chọn để bỏ phiếu, bấm lựa chọn khác để đổi phiếu. Kết quả cập nhật qua message:updated. */
export function PollCard({ pollId }: { pollId: string }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const { data: poll, error: loadError } = useQuery({ queryKey: pollKey(pollId), queryFn: () => apiFetch<PollDto>(`/polls/${pollId}`), staleTime: 30_000 });
  const vote = useMutation({
    mutationFn: (optionIndex: number) => apiFetch<PollDto>(`/polls/${pollId}/vote`, { method: 'POST', body: JSON.stringify({ optionIndex }) }),
    onSuccess: (p) => {
      setError(null);
      qc.setQueryData(pollKey(pollId), p);
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Không bỏ phiếu được.'),
  });

  if (loadError) return <ErrorNote>{loadError instanceof ApiError ? loadError.message : 'Không tải được bình chọn.'}</ErrorNote>;
  if (!poll) return <p className="text-muted">Đang tải bình chọn...</p>;
  return (
    <div data-testid="poll-card" className="flex w-full max-w-[85%] flex-col gap-2 rounded-2xl border border-line bg-surface p-3 text-ink">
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
                className={`relative flex min-h-11 w-full items-center justify-between gap-2 overflow-hidden rounded-lg border px-3 text-left ${mine ? 'border-brand font-bold' : 'border-line'}`}
              >
                <span aria-hidden className="absolute inset-y-0 left-0 bg-accent/30" style={{ width: `${pct}%` }} />
                <span className="relative flex items-center gap-2 break-words">
                  {mine && <Check size={18} aria-hidden />}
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
