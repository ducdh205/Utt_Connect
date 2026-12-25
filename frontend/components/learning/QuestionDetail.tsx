'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ANSWER_BODY_MAX, type QuestionDetailDto } from '@utt/shared';
import { CheckCircle2 } from 'lucide-react';
import { useState } from 'react';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { Button } from '@/components/ui/Button';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { isDenied, LoadState } from '@/components/ui/LoadState';
import { TextSkeleton } from '@/components/ui/Skeleton';
import { apiFetch, errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/time';
import { useModeration } from './useModeration';

/** Khóa chung: danh sách câu hỏi và từng câu. Trả lời, chọn đáp án hay xóa thì làm mới cả hai. */
export const qaKey = ['qa'] as const;

export const useQuestion = (id: string | undefined) =>
  useQuery({
    queryKey: [...qaKey, 'one', id],
    queryFn: () => apiFetch<QuestionDetailDto>(`/questions/${id}`),
    enabled: !!id,
  });

/** `draftOnly`: câu hỏi đã rời danh sách, chỉ còn câu trả lời đang gõ dở; chưa gõ gì thì không hiện gì. */
export function QuestionDetail({ id, draftOnly }: { id: string; draftOnly?: boolean }) {
  const qc = useQueryClient();
  const query = useQuestion(id);
  const denied = isDenied(query.error);
  const hidden = draftOnly || denied;
  const q = hidden ? undefined : query.data;
  const [error, setError] = useState<string | null>(null);
  const [body, setBody] = useState('');
  /** Việc đang chờ: gửi câu trả lời, hoặc id câu trả lời đang được chọn. */
  const [busy, setBusy] = useState<string | null>(null);
  const mod = useModeration();

  // Tải lại được thì lời báo lần gửi hỏng không còn đúng nữa.
  const [loadedAt, setLoadedAt] = useState(query.dataUpdatedAt);
  if (loadedAt !== query.dataUpdatedAt) {
    setLoadedAt(query.dataUpdatedAt);
    setError(null);
  }

  const refresh = () => qc.invalidateQueries({ queryKey: qaKey });

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !body.trim()) return;
    setBusy('send');
    setError(null);
    try {
      await apiFetch(`/questions/${id}/answers`, { method: 'POST', body: JSON.stringify({ body }) });
      setBody('');
      await refresh();
    } catch (err) {
      setError(errorMessage(err, 'Không gửi được câu trả lời.'));
    } finally {
      setBusy(null);
    }
  }

  async function accept(answerId: string) {
    setBusy(answerId);
    setError(null);
    try {
      await apiFetch(`/answers/${answerId}/accept`, { method: 'POST' });
      await refresh();
    } catch (err) {
      setError(errorMessage(err, 'Không chọn được câu trả lời.'));
    } finally {
      setBusy(null);
    }
  }

  if (draftOnly && !body) return null;
  return (
    <div className="flex flex-col gap-3 border-t border-line p-4 first:border-t-0" data-testid="question-detail">
      {draftOnly && !denied ? (
        <p role="status" className="text-muted">
          Câu hỏi này không còn trong danh sách. Câu trả lời đang gõ của bạn vẫn còn ở đây.
        </p>
      ) : (
        <LoadState q={query} label="Đang tải câu hỏi…" message="Không tải được câu hỏi.">
          <TextSkeleton lines={3} />
        </LoadState>
      )}
      {q && (
        <>
          <p className="break-words whitespace-pre-wrap text-ink">{q.body}</p>
          {q.acceptedHidden && <p className="text-muted">Câu trả lời được chọn hiện không xem được.</p>}
          <ul className="flex flex-col gap-2">
            {q.answers.map((a) => (
              <li
                key={a.id}
                data-testid="answer-item"
                className={`rounded-lg border p-3 ${a.accepted ? 'border-ok' : 'border-line'}`}
              >
                {a.accepted && (
                  <p className="mb-1 flex items-center gap-1 font-semibold text-ok">
                    <CheckCircle2 size={18} aria-hidden />
                    Đáp án được chọn
                  </p>
                )}
                <div className="flex items-start gap-1">
                  <p className="min-w-0 flex-1 break-words whitespace-pre-wrap text-ink">{a.body}</p>
                  <SafetyMenu
                    className="-mt-2 -mr-2 shrink-0"
                    targetType="ANSWER"
                    targetId={a.id}
                    noun="câu trả lời"
                    report={!mod.mine(a.author.id)}
                    remove={
                      mod.canRemove(a.author.id)
                        ? {
                            confirm: 'Câu trả lời này sẽ không còn hiển thị với ai.',
                            onConfirm: async () => {
                              await apiFetch(`/answers/${a.id}`, { method: 'DELETE' });
                              await refresh();
                            },
                          }
                        : undefined
                    }
                  />
                </div>
                <p className="text-sm text-muted">
                  {a.author.name} · {formatDate(a.createdAt)}
                </p>
                {q.canAccept && !a.accepted && (
                  <Button
                    variant="outline"
                    busy={busy === a.id}
                    busyLabel="Đang chọn…"
                    disabled={!!busy}
                    onClick={() => void accept(a.id)}
                    className="mt-2"
                  >
                    Chọn là đáp án
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {q.answers.length === 0 && !q.acceptedHidden && <p className="text-muted">Chưa có câu trả lời.</p>}
        </>
      )}
      {/* Không còn được xem thì ẩn hết, trừ câu trả lời đang gõ dở. */}
      {(q || (hidden && body)) && (
        <form onSubmit={(e) => void send(e)} className="flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Câu trả lời của bạn</span>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={ANSWER_BODY_MAX}
              rows={3}
              className="rounded-lg border border-field bg-surface px-3 py-2 text-base text-ink"
            />
          </label>
          {error && <ErrorNote>{error}</ErrorNote>}
          <Button
            type="submit"
            busy={busy === 'send'}
            busyLabel="Đang gửi…"
            disabled={!!busy || !body.trim()}
            className="lg:self-end"
          >
            Gửi trả lời
          </Button>
        </form>
      )}
    </div>
  );
}
