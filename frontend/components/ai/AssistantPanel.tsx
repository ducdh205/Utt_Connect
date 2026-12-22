'use client';

import { FileText, Send } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';

const QUESTION_MAX = 500;

interface Source {
  documentId: string;
  title: string;
  page?: number;
}
interface Exchange {
  id: number;
  question: string;
  answer: string;
  sources: Source[];
}

/** Trợ lý của môn: chỉ trả lời từ tài liệu mà người hỏi được phép xem. Nguồn mở tài liệu qua API (có kiểm quyền). */
export function AssistantPanel({ courseId }: { courseId: string }) {
  const [question, setQuestion] = useState('');
  const [items, setItems] = useState<Exchange[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await apiFetch<{ answer: string; sources: Source[] }>(`/courses/${courseId}/ai/ask`, {
        method: 'POST',
        body: JSON.stringify({ question: q }),
      });
      setItems((cur) => [...cur, { id: ++seq.current, question: q, answer: r.answer, sources: r.sources }]);
      setQuestion('');
    } catch (err) {
      setError(errorMessage(err, 'Không gửi được câu hỏi, hãy thử lại.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4" data-testid="assistant">
      <h2 className="text-lg font-bold text-brand">Trợ lý môn học</h2>
      <p className="text-muted">
        Câu trả lời chỉ lấy từ các tài liệu của môn mà bạn được xem. Trợ lý không dùng thông tin bên ngoài.
      </p>

      <form
        onSubmit={submit}
        className="flex flex-col gap-2 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-4"
      >
        <label htmlFor="ai-question" className="font-semibold text-ink">
          Câu hỏi của bạn
        </label>
        <textarea
          id="ai-question"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={QUESTION_MAX}
          rows={3}
          placeholder="Ví dụ: Độ phức tạp của sắp xếp nổi bọt là gì?"
          className="min-h-11 rounded-lg border border-line bg-surface p-3 text-base text-ink"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-muted">
            {question.length}/{QUESTION_MAX}
          </span>
          <button
            type="submit"
            disabled={busy || question.trim().length === 0}
            className="flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 font-semibold text-on-accent disabled:opacity-50"
          >
            <Send size={18} aria-hidden /> {busy ? 'Đang tìm...' : 'Hỏi'}
          </button>
        </div>
      </form>

      {error && <ErrorNote>{error}</ErrorNote>}

      {items.length === 0 && !busy && (
        <p
          className="rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-4 text-muted"
          data-testid="assistant-empty"
        >
          Chưa có câu hỏi nào. Hãy hỏi về nội dung tài liệu của môn.
        </p>
      )}

      <div aria-live="polite" className="flex flex-col gap-4" data-testid="assistant-list">
        {items.map((x) => (
          <article
            key={x.id}
            className="flex flex-col gap-3 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-4"
            data-testid="assistant-answer"
          >
            <p className="font-semibold text-brand">{x.question}</p>
            <p className="whitespace-pre-line text-base text-ink">{x.answer}</p>
            {x.sources.length > 0 && (
              <div className="flex flex-col gap-2">
                <p className="text-sm font-semibold text-muted">Nguồn</p>
                <ul className="flex flex-col gap-2">
                  {x.sources.map((s) => (
                    <li key={s.documentId}>
                      <a
                        href={`/api/documents/${s.documentId}/content`}
                        target="_blank"
                        rel="noreferrer"
                        data-testid="assistant-source"
                        className="flex min-h-11 items-center gap-2 rounded-lg border border-line bg-canvas px-3 font-semibold text-brand underline"
                      >
                        <FileText size={18} aria-hidden />
                        <span>
                          {s.title}
                          {s.page ? `, trang ${s.page}` : ''}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </article>
        ))}
        {busy && (
          <p
            className="rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-4 text-muted"
            data-testid="assistant-loading"
          >
            Đang tìm trong tài liệu môn học...
          </p>
        )}
      </div>
    </div>
  );
}
