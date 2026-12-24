'use client';

import { type InfiniteData, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { REVIEW_BODY_MAX, type CourseReviewDto, type ReviewPage, type ReviewStatusDto } from '@utt/shared';
import { useState } from 'react';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { LoadState } from '@/components/ui/LoadState';
import { MoreButton } from '@/components/ui/MoreButton';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { apiFetch, errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/time';
import { useModeration } from './useModeration';

const LEVELS = [1, 2, 3, 4, 5] as const;
const LEVEL_LABEL: Record<number, string> = { 1: 'rất dễ', 2: 'dễ', 3: 'vừa', 4: 'khó', 5: 'rất khó' };

/** Kinh nghiệm học môn: ai cũng đọc; chỉ người đã học xong (lớp đã lưu trữ) mới viết, viết lại thì ghi đè. */
export function ExperiencePanel({ courseId }: { courseId: string }) {
  const qc = useQueryClient();
  const key = ['reviews', courseId];
  const q = useInfiniteQuery({
    queryKey: [...key, 'list'],
    initialPageParam: '',
    queryFn: ({ pageParam }) =>
      apiFetch<ReviewPage>(`/courses/${courseId}/reviews${pageParam && `?cursor=${encodeURIComponent(pageParam)}`}`),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const statusQuery = useQuery({
    queryKey: [...key, 'status'],
    queryFn: () => apiFetch<ReviewStatusDto>(`/courses/${courseId}/reviews/status`),
  });
  const status = statusQuery.data;
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const [error, setError] = useState<string | null>(null);
  /** Phần đang sửa dở; chưa sửa gì thì hiện bài đã lưu. */
  const [draft, setDraft] = useState<{ body?: string; difficulty?: number }>({});
  const body = draft.body ?? status?.mine?.body ?? '';
  const difficulty = draft.difficulty ?? status?.mine?.difficulty ?? 0;
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const mod = useModeration();

  /** Hiện ngay bài vừa lưu, để tải lại có hỏng thì vẫn thấy. */
  function show(mine: CourseReviewDto) {
    qc.setQueryData<ReviewStatusDto>([...key, 'status'], (old) => old && { ...old, mine });
    qc.setQueryData<InfiniteData<ReviewPage>>([...key, 'list'], (old) => {
      if (!old) return old;
      const known = old.pages.some((p) => p.items.some((r) => r.id === mine.id));
      const pages = old.pages.map((p, i) => ({
        ...p,
        items: known ? p.items.map((r) => (r.id === mine.id ? mine : r)) : i ? p.items : [mine, ...p.items],
      }));
      return { ...old, pages };
    });
  }

  /** Bài của mình vừa lưu hoặc vừa xóa: tải lại rồi bỏ phần sửa dở. */
  async function reload() {
    await qc.invalidateQueries({ queryKey: key });
    setDraft({});
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (difficulty < 1) {
      setError('Hãy chọn độ khó từ 1 đến 5.');
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const mine = await apiFetch<CourseReviewDto>(`/courses/${courseId}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ body, difficulty }),
      });
      show(mine);
      await reload();
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err, 'Không lưu được kinh nghiệm.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-bold text-brand">Kinh nghiệm</h2>
      {q.data && (
        <LoadState
          q={statusQuery}
          label="Đang tải…"
          message="Không xem được bạn đã học xong môn này chưa."
        />
      )}
      {status && !status.completed && (
        <p className="text-muted">
          Chỉ sinh viên đã học xong môn này mới viết được kinh nghiệm. Bạn vẫn đọc được bài của các bạn khác.
        </p>
      )}
      {status?.completed && (
        <form
          onSubmit={(e) => void submit(e)}
          data-testid="review-form"
          className="flex flex-col gap-3 rounded-2xl bg-surface p-4"
        >
          <p className="font-semibold text-brand">
            {status.mine ? 'Sửa kinh nghiệm của bạn' : 'Chia sẻ kinh nghiệm của bạn'}
          </p>
          <fieldset className="flex flex-col gap-1">
            <legend className="font-semibold">Độ khó (1 rất dễ, 5 rất khó)</legend>
            <div role="radiogroup" aria-label="Độ khó" className="flex flex-wrap gap-2">
              {LEVELS.map((n) => (
                <label
                  key={n}
                  className="flex size-11 cursor-pointer items-center justify-center rounded-lg border border-brand font-bold text-brand has-checked:bg-brand has-checked:text-on-brand has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand"
                >
                  <input
                    type="radio"
                    name="difficulty"
                    value={n}
                    checked={difficulty === n}
                    onChange={() => setDraft({ ...draft, difficulty: n })}
                    aria-label={`${n} - ${LEVEL_LABEL[n]}`}
                    className="sr-only"
                  />
                  <span aria-hidden>{n}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Kinh nghiệm học môn này</span>
            <textarea
              value={body}
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
              maxLength={REVIEW_BODY_MAX}
              rows={5}
              required
              className="rounded-lg border border-field bg-surface px-3 py-2 text-base text-ink"
            />
          </label>
          {error && <ErrorNote>{error}</ErrorNote>}
          <Button type="submit" busy={busy} busyLabel="Đang lưu…" disabled={!body.trim()} className="lg:self-end">
            {status.mine ? 'Cập nhật' : 'Đăng kinh nghiệm'}
          </Button>
          {saved && (
            <p role="status" className="text-ink">
              Đã lưu kinh nghiệm của bạn.
            </p>
          )}
        </form>
      )}
      {!q.isFetchNextPageError && (
        <LoadState q={q} label="Đang tải kinh nghiệm…" message="Không tải được kinh nghiệm môn học.">
          <RowSkeleton rows={3} />
        </LoadState>
      )}
      {q.data && items.length === 0 && (
        <EmptyState title="Chưa có kinh nghiệm nào." hint="Ai học xong môn này có thể viết lại cho khóa sau." />
      )}
      <ul className="flex flex-col gap-3">
        {items.map((r) => (
          <Card as="li" key={r.id} data-testid="review-item" className="flex flex-col gap-1 p-4">
            <div className="flex items-start justify-between gap-1">
              <p className="font-semibold text-brand">
                Độ khó {r.difficulty}/5 ({LEVEL_LABEL[r.difficulty]})
              </p>
              <SafetyMenu
                className="-mt-2 -mr-2 shrink-0"
                targetType="COURSE_REVIEW"
                targetId={r.id}
                noun="bài kinh nghiệm"
                report={!mod.mine(r.author.id)}
                remove={
                  mod.canRemove(r.author.id)
                    ? {
                        confirm:
                          mod.mine(r.author.id)
                            ? 'Bài kinh nghiệm của bạn sẽ bị xóa, bạn có thể viết lại sau.'
                            : 'Bài kinh nghiệm này sẽ không còn hiển thị với ai.',
                        onConfirm: async () => {
                          await apiFetch(`/reviews/${r.id}`, { method: 'DELETE' });
                          setSaved(false);
                          await reload();
                        },
                      }
                    : undefined
                }
              />
            </div>
            <p className="break-words whitespace-pre-wrap text-ink">{r.body}</p>
            <p className="text-sm text-muted">
              {r.author.name} · {formatDate(r.createdAt)}
            </p>
          </Card>
        ))}
      </ul>
      <MoreButton q={q} message="Không tải thêm được kinh nghiệm." />
    </div>
  );
}
