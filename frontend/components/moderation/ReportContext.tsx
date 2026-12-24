'use client';

import type { ReportContextDto } from '@utt/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { apiFetch, errorMessage } from '@/lib/api';
import { formatTime } from '@/lib/time';

/** Vài tin nhắn đứng trước tin bị báo cáo, chỉ tải khi điều hành viên bấm xem. */
export function ReportContext({ reportId, onError }: { reportId: string; onError: (message: string | null) => void }) {
  const [context, setContext] = useState<ReportContextDto | null>(null);

  const [busy, setBusy] = useState(false);

  async function load() {
    onError(null);
    setBusy(true);
    try {
      setContext(await apiFetch<ReportContextDto>(`/moderation/reports/${reportId}/context`));
    } catch (e) {
      onError(errorMessage(e, 'Không tải được ngữ cảnh.'));
    } finally {
      setBusy(false);
    }
  }

  if (!context) {
    return (
      <Button variant="quiet" busy={busy} busyLabel="Đang tải…" className="self-start" onClick={() => void load()}>
        Xem ngữ cảnh
      </Button>
    );
  }
  return (
    <ol data-testid="report-context" className="flex flex-col gap-1 rounded-lg border border-line p-2">
      {[...context.before, context.message].map((m) => (
        <li
          key={m.id}
          className={m.id === context.message.id ? 'border-l-4 border-brand bg-canvas pl-2 font-bold' : 'pl-3'}
        >
          <span className="text-sm text-muted">
            {m.sender.name}, {formatTime(m.createdAt)}
          </span>
          <span className="block break-words whitespace-pre-wrap">{m.body}</span>
          {/* Điều hành viên không phải thành viên nên không tải được tệp: chỉ hiện tên, không có liên kết. */}
          {m.attachments.map((a) => (
            <span key={a.id} className="block text-sm text-muted">
              [Tệp đính kèm: {a.name}]
            </span>
          ))}
        </li>
      ))}
    </ol>
  );
}
