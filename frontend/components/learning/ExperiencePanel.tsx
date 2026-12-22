'use client';

import { useCallback, useEffect, useState } from 'react';
import { REVIEW_BODY_MAX, isStaff, type CourseReviewDto, type ReviewPage, type ReviewStatusDto } from '@utt/shared';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { useMe } from '@/lib/chat';
import { formatDate } from '@/lib/time';

const LEVELS = [1, 2, 3, 4, 5] as const;
const LEVEL_LABEL: Record<number, string> = { 1: 'rất dễ', 2: 'dễ', 3: 'vừa', 4: 'khó', 5: 'rất khó' };
/** Kinh nghiệm học môn: ai cũng đọc; chỉ người đã học xong (lớp đã lưu trữ) mới viết, viết lại thì ghi đè. */
export function ExperiencePanel({ courseId }: { courseId: string }) {
  const [items, setItems] = useState<CourseReviewDto[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<ReviewStatusDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [difficulty, setDifficulty] = useState(0);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const me = useMe().data;
  const staff = isStaff(me?.role);

  const load = useCallback(async () => {
    try {
      const [list, st] = await Promise.all([
        apiFetch<ReviewPage>(`/courses/${courseId}/reviews`),
        apiFetch<ReviewStatusDto>(`/courses/${courseId}/reviews/status`),
      ]);
      setItems(list.items);
      setCursor(list.nextCursor);
      setStatus(st);
      setBody(st.mine?.body ?? '');
      setDifficulty(st.mine?.difficulty ?? 0);
    } catch (e) {
      setError(errorMessage(e, 'Không tải được kinh nghiệm môn học.'));
    }
  }, [courseId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function more() {
    if (!cursor) return;
    try {
      const r = await apiFetch<ReviewPage>(`/courses/${courseId}/reviews?cursor=${encodeURIComponent(cursor)}`);
      setItems((cur) => [...(cur ?? []), ...r.items]);
      setCursor(r.nextCursor);
    } catch (e) {
      setError(errorMessage(e, 'Không tải thêm được.'));
    }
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
      await apiFetch(`/courses/${courseId}/reviews`, { method: 'POST', body: JSON.stringify({ body, difficulty }) });
      setSaved(true);
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Không lưu được kinh nghiệm.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-bold text-brand">Kinh nghiệm</h2>
      {error && <ErrorNote>{error}</ErrorNote>}
      {status && !status.completed && (
        <p className="text-muted">
          Chỉ sinh viên đã học xong môn này mới viết được kinh nghiệm. Bạn vẫn đọc được bài của các bạn khác.
        </p>
      )}
      {status?.completed && (
        <form
          onSubmit={(e) => void submit(e)}
          data-testid="review-form"
          className="flex flex-col gap-3 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-3"
        >
          <p className="font-semibold text-brand">
            {status.mine ? 'Sửa kinh nghiệm của bạn' : 'Chia sẻ kinh nghiệm của bạn'}
          </p>
          <fieldset className="flex flex-col gap-1">
            <legend className="font-semibold">Độ khó (1 rất dễ, 5 rất khó)</legend>
            <div role="radiogroup" aria-label="Độ khó" className="flex gap-2">
              {LEVELS.map((n) => (
                <label
                  key={n}
                  className="flex size-11 cursor-pointer items-center justify-center rounded-lg border border-brand font-bold text-brand has-checked:bg-brand has-checked:text-on-brand has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
                >
                  <input
                    type="radio"
                    name="difficulty"
                    value={n}
                    checked={difficulty === n}
                    onChange={() => setDifficulty(n)}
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
              onChange={(e) => setBody(e.target.value)}
              maxLength={REVIEW_BODY_MAX}
              rows={5}
              required
              className="rounded-lg border border-line bg-surface px-3 py-2 text-base text-ink"
            />
          </label>
          <button
            type="submit"
            disabled={busy || !body.trim()}
            className="min-h-11 rounded-lg bg-accent px-4 font-bold text-on-accent disabled:opacity-50"
          >
            {status.mine ? 'Cập nhật' : 'Đăng kinh nghiệm'}
          </button>
          {saved && (
            <p role="status" className="text-ink">
              Đã lưu kinh nghiệm của bạn.
            </p>
          )}
        </form>
      )}
      {!items && !error && <p className="text-muted">Đang tải...</p>}
      {items && items.length === 0 && <p className="text-muted">Chưa có kinh nghiệm nào.</p>}
      <ul className="flex flex-col gap-3">
        {items?.map((r) => (
          <li
            key={r.id}
            data-testid="review-item"
            className="flex flex-col gap-1 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-3"
          >
            <div className="flex items-start justify-between gap-1">
              <p className="font-semibold text-brand">
                Độ khó {r.difficulty}/5 ({LEVEL_LABEL[r.difficulty]})
              </p>
              <SafetyMenu
                className="-mt-2 -mr-2 shrink-0"
                targetType="COURSE_REVIEW"
                targetId={r.id}
                noun="bài kinh nghiệm"
                report={me?.id !== r.author.id}
                remove={
                  me?.id === r.author.id || staff
                    ? {
                        confirm:
                          me?.id === r.author.id
                            ? 'Bài kinh nghiệm của bạn sẽ bị xóa, bạn có thể viết lại sau.'
                            : 'Bài kinh nghiệm này sẽ không còn hiển thị với ai.',
                        onConfirm: async () => {
                          await apiFetch(`/reviews/${r.id}`, { method: 'DELETE' });
                          setSaved(false);
                          await load();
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
          </li>
        ))}
      </ul>
      {cursor && (
        <button
          type="button"
          onClick={() => void more()}
          className="min-h-11 rounded-lg border border-brand px-4 font-semibold text-brand"
        >
          Xem thêm
        </button>
      )}
    </div>
  );
}
