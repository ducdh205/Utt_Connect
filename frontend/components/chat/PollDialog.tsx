'use client';

import { BarChart3, Plus } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';

const MAX_OPTIONS = 10;

/** Nút "Tạo bình chọn" và hộp thoại gốc (native dialog) nhập câu hỏi cùng 2 đến 10 lựa chọn. */
export function PollDialog({ conversationId, disabled }: { conversationId: string; disabled?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filled = options.map((o) => o.trim()).filter(Boolean);
  const ready = question.trim().length > 0 && filled.length >= 2 && !busy;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/conversations/${conversationId}/polls`, {
        method: 'POST',
        body: JSON.stringify({ question, options: filled }),
      });
      setQuestion('');
      setOptions(['', '']);
      ref.current?.close();
    } catch (err) {
      setError(errorMessage(err, 'Không tạo được bình chọn.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        aria-label="Tạo bình chọn"
        disabled={disabled}
        onClick={() => ref.current?.showModal()}
        className="flex h-11 w-11 shrink-0 items-center justify-center text-brand disabled:opacity-50"
      >
        <BarChart3 size={22} aria-hidden />
      </button>
      <dialog
        ref={ref}
        aria-label="Tạo bình chọn"
        className="m-0 mt-auto w-full max-w-none rounded-t-2xl bg-surface p-0 text-ink backdrop:bg-black/50 lg:m-auto lg:max-w-md lg:rounded-2xl"
      >
        <form onSubmit={submit} className="flex flex-col gap-3 p-4">
          <p className="text-lg font-bold text-brand">Tạo bình chọn</p>
          <label className="flex flex-col gap-1">
            <span>Câu hỏi</span>
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={200}
              className="min-h-11 rounded-lg border border-field bg-surface px-3 text-base text-ink"
            />
          </label>
          {options.map((o, i) => (
            <label key={i} className="flex flex-col gap-1">
              <span>Lựa chọn {i + 1}</span>
              <input
                value={o}
                onChange={(e) => setOptions((l) => l.map((x, j) => (j === i ? e.target.value : x)))}
                maxLength={100}
                className="min-h-11 rounded-lg border border-field bg-surface px-3 text-base text-ink"
              />
            </label>
          ))}
          {options.length < MAX_OPTIONS && (
            <button
              type="button"
              onClick={() => setOptions((l) => [...l, ''])}
              className="flex min-h-11 items-center gap-2 self-start font-semibold text-brand underline"
            >
              <Plus size={18} aria-hidden />
              Thêm lựa chọn
            </button>
          )}
          {error && <ErrorNote>{error}</ErrorNote>}
          <button
            type="submit"
            disabled={!ready}
            className="min-h-11 rounded-lg bg-accent px-3 font-bold text-on-accent disabled:opacity-50"
          >
            Đăng bình chọn
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => ref.current?.close()}
            className="min-h-11 rounded-lg border border-brand px-3 font-semibold text-brand disabled:opacity-60"
          >
            Hủy
          </button>
        </form>
      </dialog>
    </>
  );
}
