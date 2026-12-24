'use client';

import { attachmentUrl, type MessageDto } from '@utt/shared';
import { Forward, Paperclip, Pin } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '@/components/ui/Avatar';
import { formatDateTime, formatTime } from '@/lib/time';
import { MessageEditBox } from './MessageEditBox';
import { MessageMenu } from './MessageMenu';
import { PollCard } from './PollCard';
import { ReadStatus } from './ReadStatus';

/** Vị trí của tin trong một cụm tin liên tiếp cùng người gửi. */
export type GroupPos = 'single' | 'first' | 'middle' | 'last';

interface BubbleProps {
  message: MessageDto;
  mine: boolean;
  showSender: boolean;
  replyTo?: MessageDto;
  /** Bỏ trống: kênh chỉ đọc. */
  onReply?: (m: MessageDto) => void;
  /** Giảng viên hoặc lớp trưởng của lớp: có mục ghim. */
  canPin?: boolean;
  onTogglePin: (m: MessageDto) => void;
  /** Hội thoại thuộc một lớp: tin của mình có menu lưu thành câu hỏi / lưu tệp. */
  inClass?: boolean;
  group?: GroupPos;
  /** Dòng "đã gửi ✓" dưới tin cuối cùng của mình. */
  showStatus?: boolean;
}

const isImage = (mime: string) => mime.startsWith('image/');

const isAudio = (mime: string) => mime.startsWith('audio/');

/** Khung bong bóng: góc dưới phía người gửi nhỏ lại, tin sau trong cụm thì cả góc trên. */
export function bubbleClass(mine: boolean, g: GroupPos): string {
  const joined = g === 'middle' || g === 'last';
  const corners = mine
    ? `rounded-br-[6px] ${joined ? 'rounded-tr-[6px]' : ''}`
    : `rounded-bl-[6px] ${joined ? 'rounded-tl-[6px]' : ''}`;
  const color = mine ? 'bg-brand text-on-brand' : 'bg-hover text-ink';
  return `max-w-[min(80%,30rem)] min-w-0 rounded-[20px] px-[14px] py-2 wrap-anywhere whitespace-pre-wrap ${corners} ${color}`;
}

export function MessageBubble({
  message,
  mine,
  showSender,
  replyTo,
  onReply,
  canPin,
  onTogglePin,
  inClass,
  group = 'single',
  showStatus,
}: BubbleProps) {
  const [editing, setEditing] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  /** Ô nhập của khung chat này: tin bị thu hồi thì nút vừa bấm mất theo, tiêu điểm về đó. */
  const composer = useRef<HTMLElement>(null);
  useEffect(() => () => {
    if (document.activeElement === document.body) composer.current?.focus();
  }, []);
  const startsGroup = group === 'single' || group === 'first';
  const endsGroup = group === 'single' || group === 'last';
  const menu = (
    // Hiện khi rê chuột, hoặc khi chạm vào tin trên điện thoại (bong bóng nhận focus). Vẫn bấm được bằng bàn phím.
    <span className="shrink-0 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
      <MessageMenu
        message={message}
        mine={mine}
        inClass={inClass}
        onReply={onReply && (() => onReply(message))}
        onEdit={() => setEditing(true)}
        onTogglePin={canPin ? () => onTogglePin(message) : undefined}
        onRecall={() =>
          (composer.current = root.current?.closest('section')?.querySelector('[aria-label="Nhập tin nhắn"]') ?? null)
        }
      />
    </span>
  );

  function stopEditing() {
    setEditing(false);
    root.current?.querySelector<HTMLElement>('[aria-haspopup=menu]')?.focus();
  }

  return (
    <div
      ref={root}
      data-testid="message"
      className={`group flex flex-col ${mine ? 'items-end' : 'items-start'} ${startsGroup ? 'mt-2' : ''}`}
    >
      {showSender && !mine && startsGroup && (
        <span className="pl-12 text-[0.8125rem] font-semibold text-muted">{message.sender.name}</span>
      )}
      <div className={`flex w-full items-end gap-1 ${mine ? 'justify-end' : ''}`}>
        {!mine && (
          <span className="w-7 shrink-0">
            {endsGroup && (
              <Avatar name={message.sender.name} id={message.sender.id} src={message.sender.avatarUrl} size="xs" />
            )}
          </span>
        )}
        {mine && menu}
        {message.pollId ? (
          <PollCard pollId={message.pollId} />
        ) : (
          <div data-bubble title={formatTime(message.createdAt)} tabIndex={0} className={bubbleClass(mine, group)}>
            {message.forwarded && (
              <span
                className={`mb-0.5 flex items-center gap-1 text-xs italic ${mine ? 'text-on-brand/80' : 'text-muted'}`}
              >
                <Forward size={12} aria-hidden /> Đã chuyển tiếp
              </span>
            )}
            {replyTo && (
              <p
                className={`mb-1 truncate border-l-4 border-current/40 pl-2 text-sm ${mine ? 'text-on-brand' : 'text-muted'}`}
              >
                {replyTo.sender.name}: {replyTo.body || '[Tệp đính kèm]'}
              </p>
            )}
            {editing ? <MessageEditBox message={message} onDone={stopEditing} /> : message.body}
            {message.editedAt && !editing && (
              <span
                title={`Sửa lúc ${formatDateTime(message.editedAt)}`}
                className={`ml-1 text-xs ${mine ? 'text-on-brand/70' : 'text-muted'}`}
              >
                (đã chỉnh sửa)
              </span>
            )}
            <span className="sr-only">{formatTime(message.createdAt)}</span>
            {message.attachments.map((a) =>
              isAudio(a.mime) ? (
                <audio
                  key={a.id}
                  controls
                  preload="metadata"
                  src={attachmentUrl(a.id)}
                  aria-label="Tin nhắn thoại"
                  className="mt-1 block h-10 w-60 max-w-full"
                />
              ) : isImage(a.mime) ? (
                <a key={a.id} href={attachmentUrl(a.id)} target="_blank" rel="noreferrer" className="mt-1 block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={attachmentUrl(a.id)} alt={a.name} className="max-h-60 rounded-lg" />
                </a>
              ) : (
                <a
                  key={a.id}
                  href={attachmentUrl(a.id)}
                  download={a.name}
                  className="mt-1 flex min-h-11 items-center gap-2 underline"
                >
                  <Paperclip size={18} aria-hidden className="shrink-0" />
                  <span className="truncate">{a.name}</span>
                </a>
              ),
            )}
          </div>
        )}
        {!mine && menu}
      </div>
      {message.pollId && (
        <span className={`px-1 text-xs text-muted ${mine ? '' : 'pl-9'}`}>{formatTime(message.createdAt)}</span>
      )}
      {message.pinnedAt && (
        <span className={`flex items-center gap-1 px-1 text-xs text-brand ${mine ? '' : 'pl-9'}`}>
          <Pin size={12} aria-hidden />
          Đã ghim
        </span>
      )}
      {mine && showStatus && !message.pollId && <ReadStatus message={message} />}
    </div>
  );
}
