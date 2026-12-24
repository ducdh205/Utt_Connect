'use client';

import { discard, type OutboxEntry, retry } from '@/lib/outbox';
import { formatTime } from '@/lib/time';
import { bubbleClass, type GroupPos } from './MessageBubble';

/** Tin của mình đang chờ gửi (mất mạng) hoặc gửi lỗi. Cùng cỡ với tin đã gửi để lúc gửi xong không nhảy. */
export function PendingMessage({ entry: e, group }: { entry: OutboxEntry; group: GroupPos }) {
  const startsGroup = group === 'single' || group === 'first';
  return (
    <div data-testid="pending-message" className={`flex flex-col items-end ${startsGroup ? 'mt-2' : ''}`}>
      <div data-bubble className={bubbleClass(true, group)}>
        {e.body}
        {e.attachmentIds.length > 0 && <p className="text-sm">[{e.attachmentIds.length} tệp đính kèm]</p>}
      </div>
      {e.status === 'pending' ? (
        <span className="px-1 text-xs text-muted">đang gửi… {formatTime(e.createdAt)}</span>
      ) : (
        <div className="flex flex-col items-end">
          <span className="px-1 text-sm font-semibold text-bad">{e.error ?? 'Không gửi được.'}</span>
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
