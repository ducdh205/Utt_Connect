'use client';

import { CheckCircle2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ANSWER_BODY_MAX, type QuestionDetailDto } from '@utt/shared';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/time';
import { useModeration } from './useModeration';

export function QuestionDetail({ id, onChanged }: { id: string; onChanged: () => void }) {
  const [q, setQ] = useState<QuestionDetailDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const mod = useModeration();

  const load = useCallback(
    () =>
      apiFetch<QuestionDetailDto>(`/questions/${id}`)
        .then(setQ)
        .catch((e: unknown) => setError(errorMessage(e, 'Không tải được câu hỏi.'))),
    [id],
  );
  useEffect(() => {
    void load();
  }, [load]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !body.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/questions/${id}/answers`, { method: 'POST', body: JSON.stringify({ body }) });
      setBody('');
      await load();
      onChanged();
    } catch (err) {
      setError(errorMessage(err, 'Không gửi được câu trả lời.'));
    } finally {
      setBusy(false);
    }
  }

  async function accept(answerId: string) {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/answers/${answerId}/accept`, { method: 'POST' });
      await load();
      onChanged();
    } catch (err) {
      setError(errorMessage(err, 'Không chọn được câu trả lời.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 border-t border-line p-3" data-testid="question-detail">
      {error && <ErrorNote>{error}</ErrorNote>}
      {!q && !error && <p className="text-muted">Đang tải...</p>}
      {q && (
        <>
          <p className="break-words whitespace-pre-wrap text-ink">{q.body}</p>
          <ul className="flex flex-col gap-2">
            {q.answers.map((a) => (
              <li
                key={a.id}
                data-testid="answer-item"
                className={`rounded-lg border p-3 ${a.accepted ? 'border-accent' : 'border-line'}`}
              >
                {a.accepted && (
                  <p className="mb-1 flex items-center gap-1 font-semibold text-brand">
                    <CheckCircle2 size={18} aria-hidden className="text-accent" />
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
                              await load();
                              onChanged();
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
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void accept(a.id)}
                    className="mt-2 min-h-11 rounded-lg border border-brand px-3 font-semibold text-brand disabled:opacity-60"
                  >
                    Chọn là đáp án
                  </button>
                )}
              </li>
            ))}
          </ul>
          {q.answers.length === 0 && <p className="text-muted">Chưa có câu trả lời.</p>}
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
            <button
              type="submit"
              disabled={busy || !body.trim()}
              className="min-h-11 rounded-lg bg-accent px-4 font-bold text-on-accent disabled:opacity-50"
            >
              Gửi trả lời
            </button>
          </form>
        </>
      )}
    </div>
  );
}
