'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { DEADLINE_KIND_LABELS, DEADLINE_KINDS, type DeadlineDto, type DeadlineKind } from '@utt/shared';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { formatDayHeading } from '@/lib/time';
import { DeadlineItem } from './DeadlineList';

/** Tab Hạn nộp: mọi thành viên xem; chỉ giảng viên của lớp tạo. Giờ nhập là giờ Việt Nam. */
export function DeadlinesTab({ sectionId, canCreate }: { sectionId: string; canCreate: boolean }) {
  const [items, setItems] = useState<DeadlineDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<DeadlineKind>('SUBMISSION');
  const [dueLocal, setDueLocal] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      apiFetch<{ items: DeadlineDto[] }>(`/sections/${sectionId}/deadlines`)
        .then((r) => setItems(r.items))
        .catch((e: unknown) => setError(errorMessage(e, 'Không tải được hạn nộp.'))),
    [sectionId],
  );
  useEffect(() => {
    void load();
  }, [load]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !title.trim() || !dueLocal) return;
    setBusy(true);
    setError(null);
    try {
      // datetime-local không có múi giờ: hiểu là giờ Việt Nam (UTC+7) bất kể máy đặt múi giờ nào.
      await apiFetch(`/sections/${sectionId}/deadlines`, {
        method: 'POST',
        body: JSON.stringify({ title, kind, dueAt: new Date(`${dueLocal}:00+07:00`).toISOString() }),
      });
      setTitle('');
      setDueLocal('');
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Không tạo được hạn nộp.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-bold text-brand">Hạn nộp</h2>
      {canCreate && (
        <form
          onSubmit={submit}
          className="flex flex-col gap-3 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-3"
        >
          <label className="flex flex-col gap-1">
            <span>Tiêu đề</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base text-ink"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span>Loại</span>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as DeadlineKind)}
              className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base text-ink"
            >
              {DEADLINE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {DEADLINE_KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span>Hạn (giờ Việt Nam)</span>
            <input
              type="datetime-local"
              value={dueLocal}
              onChange={(e) => setDueLocal(e.target.value)}
              className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base text-ink"
            />
          </label>
          <button
            type="submit"
            disabled={busy || !title.trim() || !dueLocal}
            className="min-h-11 rounded-lg bg-accent px-4 font-bold text-on-accent disabled:opacity-50"
          >
            Tạo hạn nộp
          </button>
        </form>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      {items === null && !error && <p className="text-muted">Đang tải...</p>}
      {items?.length === 0 && <p className="text-muted">Lớp chưa có hạn nộp nào.</p>}
      <div className="flex flex-col gap-3">
        {items?.map((d) => (
          <div key={d.id} className="flex flex-col gap-1">
            <p className="text-sm text-muted">{formatDayHeading(d.dueAt)}</p>
            <ul>
              <DeadlineItem d={d} showClass={false} />
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
