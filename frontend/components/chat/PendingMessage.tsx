'use client';

import { discard, type OutboxEntry, retry } from '@/lib/outbox';
import { formatTime } from '@/lib/time';

/** Tin của mình đang chờ gửi (mất mạng) hoặc gửi lỗi. */
export function PendingMessage({ entry: e }: { entry: OutboxEntry }) {
  return (
    <div data-testid="pending-message" className="mt-1 flex flex-col items-end">
      <div className="max-w-[85%] rounded-[18px] bg-brand px-3 py-2 break-words whitespace-pre-wrap text-on-brand opacity-70">
        {e.body}
        {e.attachmentIds.length > 0 && <p className="text-sm">[{e.attachmentIds.length} tệp đính kèm]</p>}
      </div>
      {e.status === 'pending' ? (
        <span className="px-1 text-xs text-muted">đang gửi… {formatTime(e.createdAt)}</span>
      ) : (
        <div className="flex flex-col items-end">
          <span className="px-1 text-sm text-ink">{e.error ?? 'Không gửi được.'}</span>
          <div className="flex">
            <button
              type="button"
              onClick={() => retry(e.clientId)}
              className="min-h-11 px-3 font-bold text-brand underline"
            >
              Thử lại
            </button>
            <button type="button" onClick={() => discard(e.clientId)} className="min-h-11 px-3 text-ink underline">
              Xóa
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
