'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { NotificationDto } from '@utt/shared';
import { useRouter } from 'next/navigation';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { ApiError, apiFetch } from '@/lib/api';
import { notificationsKey, useNotifications } from '@/lib/notifications';
import { formatShort } from '@/lib/time';

export default function NotificationsPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { data, error, isLoading } = useNotifications();

  async function open(n: NotificationDto) {
    if (!n.readAt) {
      await apiFetch(`/notifications/${n.id}/read`, { method: 'POST' }).catch(() => undefined);
      void qc.invalidateQueries({ queryKey: notificationsKey });
    }
    router.push(n.payload.url || '/');
  }

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Thông báo</h1>
      {isLoading && <p className="text-muted">Đang tải...</p>}
      {error && <ErrorNote>{error instanceof ApiError ? error.message : 'Không tải được thông báo.'}</ErrorNote>}
      {data?.items.length === 0 && <p className="text-muted">Chưa có thông báo nào.</p>}
      <ul className="flex flex-col overflow-hidden rounded-lg border border-line bg-surface">
        {data?.items.map((n) => (
          <li key={n.id} className="border-b border-line last:border-b-0">
            <button
              type="button"
              data-testid="notification-item"
              data-read={n.readAt ? 'true' : 'false'}
              onClick={() => void open(n)}
              className={`flex min-h-11 w-full items-start gap-3 px-3 py-3 text-left ${n.readAt ? '' : 'border-l-4 border-accent bg-canvas'}`}
            >
              <span className="min-w-0 flex-1">
                <span className={`block ${n.readAt ? 'text-ink' : 'font-bold text-brand'}`}>{n.payload.title}</span>
                <span className="block break-words text-ink">{n.payload.body}</span>
              </span>
              <span className="shrink-0 text-sm text-muted">{formatShort(n.createdAt)}</span>
              {!n.readAt && <span className="sr-only">Chưa đọc</span>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
