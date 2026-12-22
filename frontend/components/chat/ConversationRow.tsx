'use client';

import type { ConversationDto } from '@utt/shared';
import { Megaphone, Users } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { formatShort } from '@/lib/time';

function previewOf(c: ConversationDto): string {
  const m = c.lastMessage;
  if (!m) return 'Chưa có tin nhắn';
  const text =
    m.body ||
    (m.pollId
      ? '[Bình chọn]'
      : m.attachments.some((a) => a.mime.startsWith('audio/'))
        ? '[Tin nhắn thoại]'
        : m.attachments.length
          ? '[Tệp đính kèm]'
          : '');
  return c.type === 'DIRECT' ? text : `${m.sender.name}: ${text}`;
}

/** Ảnh của hội thoại: ảnh người kia với chat riêng, biểu tượng nhóm/kênh với chat lớp. */
export function ConversationAvatar({ c, size = 'lg' }: { c: ConversationDto; size?: 'sm' | 'md' | 'lg' }) {
  if (c.type === 'DIRECT')
    return <Avatar name={c.peer?.name ?? c.title} id={c.peer?.id ?? c.id} src={c.peer?.avatarUrl} size={size} />;
  const Icon = c.type === 'ANNOUNCEMENT' ? Megaphone : Users;
  const box = size === 'lg' ? 'h-14 w-14' : size === 'md' ? 'h-10 w-10' : 'h-8 w-8';
  return (
    <span
      aria-hidden
      className={`${box} flex shrink-0 items-center justify-center rounded-full bg-brand text-on-brand`}
    >
      <Icon size={size === 'lg' ? 26 : 18} />
    </span>
  );
}

/** Nội dung một dòng hội thoại (ảnh, tên, xem trước · thời gian, chấm chưa đọc); thẻ bao do nơi dùng quyết định. */
export function ConversationRowBody({ c, compact }: { c: ConversationDto; compact?: boolean }) {
  const unread = c.unreadCount > 0;
  return (
    <>
      <ConversationAvatar c={c} size={compact ? 'md' : 'lg'} />
      <span className="min-w-0 flex-1">
        <span className={`block truncate ${unread ? 'font-bold text-ink' : 'font-semibold text-ink'}`}>{c.title}</span>
        <span className={`flex gap-1 text-sm ${unread ? 'font-semibold text-ink' : 'text-muted'}`}>
          <span className="truncate">{previewOf(c)}</span>
          {c.lastMessage && <span className="shrink-0">· {formatShort(c.lastMessage.createdAt)}</span>}
        </span>
      </span>
      {unread && (
        <span
          data-testid="unread-badge"
          aria-label={`${c.unreadCount} tin chưa đọc`}
          className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-accent px-2 text-xs font-bold text-on-accent"
        >
          {c.unreadCount > 99 ? '99+' : c.unreadCount}
        </span>
      )}
    </>
  );
}
