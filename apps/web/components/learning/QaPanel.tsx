'use client';

import { CheckCircle2, MessageSquarePlus } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ANSWER_BODY_MAX, QUESTION_BODY_MAX, QUESTION_TITLE_MAX, type QuestionDetailDto, type QuestionDto, type QuestionPage } from '@utt/shared';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { ApiError, apiFetch } from '@/lib/api';
import { useMe } from '@/lib/chat';
import { formatDate } from '@/lib/time';

const msg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

/** Báo cáo nội dung của người khác; xóa được nội dung của mình, hoặc mọi nội dung nếu là người kiểm duyệt. */
function useModeration() {
  const me = useMe().data;
  const staff = me?.role === 'ADMIN' || me?.role === 'MODERATOR';
  return { mine: (authorId: string) => me?.id === authorId, canRemove: (authorId: string) => me?.id === authorId || staff };
}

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
      setError(msg(e, 'Không tải được danh sách câu hỏi.'));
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
      setError(msg(e, 'Không tải thêm được câu hỏi.'));
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-brand">Hỏi đáp</h2>
        <button type="button" data-testid="ask-open" onClick={() => setAsking(true)} className="flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 font-bold text-brand">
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
                {q.author.name} · {formatDate(q.createdAt)} · {q.answerCount} trả lời{q.acceptedAnswerId ? ' · Đã có đáp án' : ''}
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
        <button type="button" onClick={() => void more()} className="min-h-11 rounded-lg border border-brand px-4 font-semibold text-brand">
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

function QuestionDetail({ id, onChanged }: { id: string; onChanged: () => void }) {
  const [q, setQ] = useState<QuestionDetailDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const mod = useModeration();

  const load = useCallback(
    () =>
      apiFetch<QuestionDetailDto>(`/questions/${id}`)
        .then(setQ)
        .catch((e: unknown) => setError(msg(e, 'Không tải được câu hỏi.'))),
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
      setError(msg(err, 'Không gửi được câu trả lời.'));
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
      setError(msg(err, 'Không chọn được câu trả lời.'));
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
              <li key={a.id} data-testid="answer-item" className={`rounded-lg border p-3 ${a.accepted ? 'border-accent' : 'border-line'}`}>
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
                  <button type="button" disabled={busy} onClick={() => void accept(a.id)} className="mt-2 min-h-11 rounded-lg border border-brand px-3 font-semibold text-brand disabled:opacity-60">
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
              <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={ANSWER_BODY_MAX} rows={3} className="rounded-lg border border-line bg-surface px-3 py-2 text-base text-ink" />
            </label>
            <button type="submit" disabled={busy || !body.trim()} className="min-h-11 rounded-lg bg-accent px-4 font-bold text-brand disabled:opacity-50">
              Gửi trả lời
            </button>
          </form>
        </>
      )}
    </div>
  );
}

function AskDialog({ open, courseId, onClose, onAsked }: { open: boolean; courseId: string; onClose: () => void; onAsked: (q: QuestionDto) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setError(null);
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const q = await apiFetch<QuestionDto>(`/courses/${courseId}/questions`, { method: 'POST', body: JSON.stringify({ title, body }) });
      setTitle('');
      setBody('');
      onAsked(q);
      onClose();
    } catch (err) {
      setError(msg(err, 'Không đăng được câu hỏi.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} aria-label="Đặt câu hỏi" onClose={onClose} className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-surface p-4 text-ink backdrop:bg-ink/50">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
        <h2 className="text-lg font-bold text-brand">Đặt câu hỏi</h2>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Tiêu đề</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={QUESTION_TITLE_MAX} required className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base text-ink" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Nội dung</span>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={QUESTION_BODY_MAX} rows={5} required className="rounded-lg border border-line bg-surface px-3 py-2 text-base text-ink" />
        </label>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="min-h-11 flex-1 rounded-lg border border-brand bg-surface px-4 font-bold text-brand">
            Hủy
          </button>
          <button type="submit" disabled={busy || !title.trim() || !body.trim()} className="min-h-11 flex-1 rounded-lg bg-accent px-4 font-bold text-brand disabled:opacity-50">
            Đăng câu hỏi
          </button>
        </div>
      </form>
    </dialog>
  );
}
