'use client';

import { FileText, Send } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { Loading } from '@/components/ui/Loading';
import { TextSkeleton } from '@/components/ui/Skeleton';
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

      <form onSubmit={submit} className="flex flex-col gap-2 rounded-2xl bg-surface p-4">
        <label htmlFor="ai-question" className="font-semibold text-ink">
          Câu hỏi của bạn
        </label>
        <textarea
          id="ai-question"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          readOnly={busy}
          maxLength={QUESTION_MAX}
          rows={3}
          placeholder="Ví dụ: Độ phức tạp của sắp xếp nổi bọt là gì?"
          className="min-h-11 rounded-lg border border-field bg-surface p-3 text-base text-ink"
        />
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-muted">
            {question.length}/{QUESTION_MAX}
          </span>
          <Button type="submit" busy={busy} busyLabel="Đang tìm…" disabled={!question.trim()}>
            <Send size={18} aria-hidden />
            Hỏi
          </Button>
        </div>
      </form>

      {items.length === 0 && !busy && (
        <div data-testid="assistant-empty">
          <EmptyState title="Chưa có câu hỏi nào." hint="Hãy hỏi về nội dung tài liệu của môn." />
        </div>
      )}

      <div aria-live="polite" className="flex flex-col gap-4" data-testid="assistant-list">
        {items.map((x) => (
          <Card as="article" key={x.id} className="flex flex-col gap-3 p-4" data-testid="assistant-answer">
            <p className="font-semibold break-words text-brand">{x.question}</p>
            <p className="text-base break-words whitespace-pre-line text-ink">{x.answer}</p>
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
                        <FileText size={18} aria-hidden className="shrink-0" />
                        <span className="min-w-0 break-words">
                          {s.title}
                          {s.page ? `, trang ${s.page}` : ''}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        ))}
      </div>
      {busy && (
        <Loading label="Đang tìm trong tài liệu môn học…">
          <Card className="flex flex-col gap-3 p-4">
            <p className="font-semibold break-words text-brand">{question.trim()}</p>
            <TextSkeleton lines={3} />
          </Card>
        </Loading>
      )}
    </div>
  );
}
