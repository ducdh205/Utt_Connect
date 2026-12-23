'use client';

import { useState } from 'react';
import { QUESTION_BODY_MAX, QUESTION_TITLE_MAX, type QuestionDto } from '@utt/shared';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { useModalDialog } from '@/lib/dialog';

export function AskDialog({
  open,
  courseId,
  onClose,
  onAsked,
}: {
  open: boolean;
  courseId: string;
  onClose: () => void;
  onAsked: (q: QuestionDto) => void;
}) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ref = useModalDialog(open, () => setError(null));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const q = await apiFetch<QuestionDto>(`/courses/${courseId}/questions`, {
        method: 'POST',
        body: JSON.stringify({ title, body }),
      });
      setTitle('');
      setBody('');
      onAsked(q);
      onClose();
    } catch (err) {
      setError(errorMessage(err, 'Không đăng được câu hỏi.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      aria-label="Đặt câu hỏi"
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-surface p-4 text-ink backdrop:bg-black/50"
    >
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
        <h2 className="text-lg font-bold text-brand">Đặt câu hỏi</h2>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Tiêu đề</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={QUESTION_TITLE_MAX}
            required
            className="min-h-11 rounded-lg border border-field bg-surface px-3 text-base text-ink"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Nội dung</span>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={QUESTION_BODY_MAX}
            rows={5}
            required
            className="rounded-lg border border-field bg-surface px-3 py-2 text-base text-ink"
          />
        </label>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 flex-1 rounded-lg border border-brand bg-surface px-4 font-bold text-brand"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={busy || !title.trim() || !body.trim()}
            className="min-h-11 flex-1 rounded-lg bg-accent px-4 font-bold text-on-accent disabled:opacity-50"
          >
            Đăng câu hỏi
          </button>
        </div>
      </form>
    </dialog>
  );
}
