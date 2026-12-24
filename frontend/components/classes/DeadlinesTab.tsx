'use client';

import { useQueryClient } from '@tanstack/react-query';
import { DEADLINE_KIND_LABELS, DEADLINE_KINDS, type DeadlineKind } from '@utt/shared';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { LoadState } from '@/components/ui/LoadState';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { apiFetch, errorMessage } from '@/lib/api';
import { deadlinesKey, useSectionDeadlines } from '@/lib/deadlines';
import { DeadlineItem } from './DeadlineList';

const field = 'min-h-11 w-full min-w-0 rounded-lg border border-field bg-surface px-3 text-base text-ink';

/** Tab Hạn nộp: mọi thành viên xem; chỉ giảng viên của lớp tạo. Giờ nhập là giờ Việt Nam. */
export function DeadlinesTab({ sectionId, canCreate }: { sectionId: string; canCreate: boolean }) {
  const qc = useQueryClient();
  const q = useSectionDeadlines(sectionId);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<DeadlineKind>('SUBMISSION');
  const [dueLocal, setDueLocal] = useState('');
  const [busy, setBusy] = useState(false);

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
      await qc.invalidateQueries({ queryKey: deadlinesKey });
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
        <form onSubmit={submit} className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
          <label className="flex flex-col gap-1">
            <span>Tiêu đề</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              className={field}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span>Loại</span>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as DeadlineKind)}
              className={field}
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
              className={field}
            />
          </label>
          {error && <ErrorNote>{error}</ErrorNote>}
          <Button
            type="submit"
            busy={busy}
            busyLabel="Đang tạo…"
            disabled={!title.trim() || !dueLocal}
            className="lg:self-end"
          >
            Tạo hạn nộp
          </Button>
        </form>
      )}
      <LoadState q={q} label="Đang tải hạn nộp…" message="Không tải được hạn nộp.">
        <RowSkeleton rows={3} />
      </LoadState>
      {q.data?.length === 0 && (
        <EmptyState title="Lớp chưa có hạn nộp nào." hint="Khi có hạn mới, bạn thấy ở đây, ở bảng tin và trong Lịch." />
      )}
      <ul className="flex flex-col gap-3">
        {q.data?.map((d) => (
          <DeadlineItem key={d.id} d={d} showClass={false} />
        ))}
      </ul>
    </div>
  );
}
