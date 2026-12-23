'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { NotificationDto } from '@utt/shared';
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  GraduationCap,
  Heart,
  HelpCircle,
  MessageCircle,
  ShieldAlert,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { notificationsKey, useNotifications } from '@/lib/notifications';
import { formatRelative } from '@/lib/time';

/** Biểu tượng theo loại thông báo, để lướt là biết ai làm gì (như Facebook). */
function iconFor(type: string): LucideIcon {
  if (type === 'post.reacted') return Heart;
  if (type === 'post.commented') return MessageCircle;
  if (type === 'question.answered') return HelpCircle;
  if (type === 'answer.accepted') return CheckCircle2;
  if (type === 'deadline.due') return CalendarClock;
  if (type.startsWith('user.')) return ShieldAlert;
  if (type.startsWith('group.')) return Users;
  if (type.startsWith('section.') || type.startsWith('course.')) return GraduationCap;
  return Bell;
}

function TypeIcon({ type }: { type: string }) {
  const Icon = iconFor(type);
  return <Icon size={22} />;
}

/** Danh sách thông báo có bộ lọc Tất cả / Chưa đọc; dùng ở trang /notifications và bảng thả xuống trên thanh trên. */
export function NotificationList({ onOpen, limit }: { onOpen?: () => void; limit?: number }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { data, error, isLoading } = useNotifications();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const items = (data?.items ?? []).filter((n) => !unreadOnly || !n.readAt).slice(0, limit);

  async function open(n: NotificationDto) {
    if (!n.readAt) {
      await apiFetch(`/notifications/${n.id}/read`, { method: 'POST' }).catch(() => undefined);
      void qc.invalidateQueries({ queryKey: notificationsKey });
    }
    onOpen?.();
    router.push(n.payload.url || '/');
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2" role="group" aria-label="Lọc thông báo">
        {[
          { v: false, label: 'Tất cả' },
          { v: true, label: 'Chưa đọc' },
        ].map((f) => (
          <button
            key={f.label}
            type="button"
            aria-pressed={unreadOnly === f.v}
            onClick={() => setUnreadOnly(f.v)}
            className={`min-h-9 rounded-full px-3 font-semibold ${unreadOnly === f.v ? 'bg-brand-soft text-brand' : 'text-ink hover:bg-hover'}`}
          >
            {f.label}
          </button>
        ))}
      </div>
      {isLoading && <RowSkeleton rows={4} />}
      {error && <ErrorNote>{errorMessage(error, 'Không tải được thông báo.')}</ErrorNote>}
      {data && items.length === 0 && (
        <p className="px-2 py-4 text-muted">{unreadOnly ? 'Không có thông báo chưa đọc.' : 'Chưa có thông báo nào.'}</p>
      )}
      <ul className="flex flex-col">
        {items.map((n) => (
          <li key={n.id}>
            <button
              type="button"
              data-testid="notification-item"
              data-read={n.readAt ? 'true' : 'false'}
              onClick={() => void open(n)}
              className={`flex min-h-11 w-full items-start gap-3 rounded-lg p-2 text-left hover:bg-hover ${n.readAt ? '' : 'bg-brand-soft/60'}`}
            >
              <span
                aria-hidden
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand text-on-brand"
              >
                <TypeIcon type={n.type} />
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block break-words ${n.readAt ? 'text-ink' : 'font-bold text-brand'}`}>
                  {n.payload.title}
                </span>
                <span className="block break-words text-ink">{n.payload.body}</span>
                <span className={`block text-sm ${n.readAt ? 'text-muted' : 'font-semibold text-brand'}`}>
                  {formatRelative(n.createdAt)}
                </span>
              </span>
              {!n.readAt && (
                <span className="mt-4 h-3 w-3 shrink-0 rounded-full bg-accent">
                  <span className="sr-only">Chưa đọc</span>
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
