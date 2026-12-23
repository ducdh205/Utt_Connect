'use client';

import { TOPICS, TOPIC_LABELS, type Topic } from '@utt/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { useModalDialog } from '@/lib/dialog';

/** Hộp thoại cho quản trị trang: đăng bài hoặc tạo sự kiện. Giờ nhập là giờ Việt Nam (UTC+7). */
export function PageDialog({
  kind,
  open,
  pageId,
  onClose,
  onDone,
}: {
  kind: 'post' | 'event';
  open: boolean;
  pageId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [topic, setTopic] = useState<Topic>('EVENT');
  const [body, setBody] = useState('');
  const [title, setTitle] = useState('');
  const [place, setPlace] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ref = useModalDialog(open);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (kind === 'post') {
        await apiFetch(`/pages/${pageId}/posts`, { method: 'POST', body: JSON.stringify({ topic, body }) });
        setBody('');
      } else {
        await apiFetch(`/pages/${pageId}/events`, {
          method: 'POST',
          body: JSON.stringify({ title, place, startsAt: new Date(`${startsAt}:00+07:00`).toISOString() }),
        });
        setTitle('');
        setPlace('');
        setStartsAt('');
      }
      onDone();
      ref.current?.close();
    } catch (err) {
      setError(errorMessage(err, 'Không thực hiện được.'));
    } finally {
      setBusy(false);
    }
  }

  const label = kind === 'post' ? 'Đăng bài cho trang' : 'Tạo sự kiện';
  return (
    <dialog ref={ref} aria-label={label} onClose={onClose} className="modal">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
        <p className="text-lg font-bold text-brand">{label}</p>
        {kind === 'post' ? (
          <>
            <label className="flex flex-col gap-1">
              <span className="font-bold">Chủ đề</span>
              <select
                value={topic}
                onChange={(e) => setTopic(e.target.value as Topic)}
                className="min-h-11 rounded-lg border border-field bg-surface px-3 text-base"
              >
                {TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {TOPIC_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-bold">Nội dung</span>
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={5}
                required
                className="rounded-lg border border-field bg-surface px-3 py-2 text-base"
              />
            </label>
          </>
        ) : (
          <>
            <label className="flex flex-col gap-1">
              <span className="font-bold">Tên sự kiện</span>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="min-h-11 rounded-lg border border-field bg-surface px-3 text-base"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-bold">Địa điểm</span>
              <input
                value={place}
                onChange={(e) => setPlace(e.target.value)}
                required
                className="min-h-11 rounded-lg border border-field bg-surface px-3 text-base"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-bold">Thời gian bắt đầu (giờ Việt Nam)</span>
              <input
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                required
                className="min-h-11 rounded-lg border border-field bg-surface px-3 text-base"
              />
            </label>
          </>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={() => ref.current?.close()}>
            Hủy
          </Button>
          <Button type="submit" busy={busy} busyLabel={kind === 'post' ? 'Đang đăng…' : 'Đang tạo…'}>
            {kind === 'post' ? 'Đăng' : 'Tạo'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
