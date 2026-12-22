'use client';

import { MessageSquarePlus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { type QuestionDto, type QuestionPage } from '@utt/shared';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/time';
import { useModeration } from './useModeration';
import { QuestionDetail } from './QuestionDetail';
import { AskDialog } from './AskDialog';

/** Hỏi đáp của môn: mọi người dùng đã đăng nhập đọc, hỏi và trả lời; người hỏi hoặc giảng viên chọn câu trả lời đúng. */
export function QaPanel({ courseId, openQuestionId }: { courseId: string; openQuestionId?: string }) {
  const [items, setItems] = useState<QuestionDto[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(openQuestionId ?? null);
  const [asking, setAsking] = useState(false);
  const mod = useModeration();

  const load = useCallback(async () => {
    try {
      const r = await apiFetch<QuestionPage>(`/courses/${courseId}/questions`);
      setItems(r.items);
      setCursor(r.nextCursor);
    } catch (e) {
      setError(errorMessage(e, 'Không tải được danh sách câu hỏi.'));
    }
  }, [courseId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function more() {
    if (!cursor) return;
    try {
      const r = await apiFetch<QuestionPage>(`/courses/${courseId}/questions?cursor=${encodeURIComponent(cursor)}`);
      setItems((cur) => [...(cur ?? []), ...r.items]);
      setCursor(r.nextCursor);
    } catch (e) {
      setError(errorMessage(e, 'Không tải thêm được câu hỏi.'));
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-brand">Hỏi đáp</h2>
        <button
          type="button"
          data-testid="ask-open"
          onClick={() => setAsking(true)}
          className="flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 font-bold text-on-accent"
        >
          <MessageSquarePlus size={20} aria-hidden />
          Đặt câu hỏi
        </button>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!items && !error && <p className="text-muted">Đang tải...</p>}
      {items && items.length === 0 && <p className="text-muted">Chưa có câu hỏi nào. Hãy là người đầu tiên.</p>}
      <ul className="flex flex-col gap-3">
        {items?.map((q) => (
          <li key={q.id} data-testid="question-item" className="rounded-lg border border-line bg-surface">
            <div className="flex items-start">
              <button
                type="button"
                aria-expanded={openId === q.id}
                onClick={() => setOpenId(openId === q.id ? null : q.id)}
                className="flex min-h-11 min-w-0 flex-1 flex-col items-start gap-1 p-3 text-left"
              >
                <span className="font-semibold break-words text-ink">{q.title}</span>
                <span className="text-sm text-muted">
                  {q.author.name} · {formatDate(q.createdAt)} · {q.answerCount} trả lời
                  {q.acceptedAnswerId ? ' · Đã có đáp án' : ''}
                </span>
              </button>
              <SafetyMenu
                className="shrink-0"
                targetType="QUESTION"
                targetId={q.id}
                noun="câu hỏi"
                report={!mod.mine(q.author.id)}
                remove={
                  mod.canRemove(q.author.id)
                    ? {
                        confirm: 'Câu hỏi và các câu trả lời của nó sẽ không còn hiển thị với ai.',
                        onConfirm: async () => {
                          await apiFetch(`/questions/${q.id}`, { method: 'DELETE' });
                          if (openId === q.id) setOpenId(null);
                          await load();
                        },
                      }
                    : undefined
                }
              />
            </div>
            {openId === q.id && <QuestionDetail id={q.id} onChanged={() => void load()} />}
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
      <AskDialog
        open={asking}
        courseId={courseId}
        onClose={() => setAsking(false)}
        onAsked={(q) => {
          setOpenId(q.id);
          void load();
        }}
      />
    </div>
  );
}
