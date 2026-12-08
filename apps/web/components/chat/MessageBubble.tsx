'use client';

import type { MessageDto } from '@utt/shared';
import { Paperclip, Pin, Reply } from 'lucide-react';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { formatTime } from '@/lib/time';
import { MessageMenu } from './MessageMenu';
import { PollCard } from './PollCard';

export interface BubbleProps {
  message: MessageDto;
  mine: boolean;
  showSender: boolean;
  replyTo?: MessageDto;
  onReply: (m: MessageDto) => void;
  /** Giảng viên hoặc lớp trưởng của lớp: hiện nút ghim. */
  canPin?: boolean;
  onTogglePin?: (m: MessageDto) => void;
  /** Hội thoại thuộc một lớp: tin của mình có menu lưu thành câu hỏi / lưu tệp. */
  inClass?: boolean;
}

const isImage = (mime: string) => mime.startsWith('image/');
const url = (id: string) => `/api/attachments/${id}/content`;

export function MessageBubble({ message, mine, showSender, replyTo, onReply, canPin, onTogglePin, inClass }: BubbleProps) {
  const pinButton = canPin && onTogglePin && <PinButton pinned={!!message.pinnedAt} onClick={() => onTogglePin(message)} />;
  if (message.pollId) {
    return (
      <div data-testid="message" className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
        {showSender && !mine && <span className="px-1 text-sm text-muted">{message.sender.name}</span>}
        <div className="flex w-full items-end gap-1">
          <PollCard pollId={message.pollId} />
          {pinButton}
        </div>
        <span className="px-1 text-sm text-muted">{formatTime(message.createdAt)}</span>
      </div>
    );
  }
  return (
    <div data-testid="message" className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
      {showSender && !mine && <span className="px-1 text-sm text-muted">{message.sender.name}</span>}
      <div className="flex max-w-[85%] items-end gap-1">
        {pinButton}
        {mine && inClass && (message.body.trim() || message.attachments.length > 0) && <MessageMenu message={message} />}
        {mine && <ReplyButton onClick={() => onReply(message)} />}
        <div className={`rounded-2xl border px-3 py-2 break-words whitespace-pre-wrap ${mine ? 'border-brand bg-brand text-surface' : 'border-line bg-surface text-ink'}`}>
          {replyTo && (
            <p className={`mb-1 truncate border-l-4 border-accent pl-2 text-sm ${mine ? 'text-surface' : 'text-muted'}`}>
              {replyTo.sender.name}: {replyTo.body || '[Tệp đính kèm]'}
            </p>
          )}
          {message.body}
          {message.attachments.map((a) =>
            isImage(a.mime) ? (
              <a key={a.id} href={url(a.id)} target="_blank" rel="noreferrer" className="mt-1 block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url(a.id)} alt={a.name} className="max-h-60 rounded-lg" />
              </a>
            ) : (
              <a key={a.id} href={url(a.id)} download={a.name} className="mt-1 flex min-h-11 items-center gap-2 underline">
                <Paperclip size={18} aria-hidden />
                <span className="truncate">{a.name}</span>
              </a>
            ),
          )}
        </div>
        {!mine && <ReplyButton onClick={() => onReply(message)} />}
        {!mine && <SafetyMenu targetType="MESSAGE" targetId={message.id} noun="tin nhắn" block={{ userId: message.sender.id, name: message.sender.name }} />}
      </div>
      {message.pinnedAt && (
        <span className="flex items-center gap-1 px-1 text-sm text-brand">
          <Pin size={14} aria-hidden />
          Đã ghim
        </span>
      )}
      <span className="px-1 text-sm text-muted">{mine ? `đã gửi ✓ ${formatTime(message.createdAt)}` : formatTime(message.createdAt)}</span>
    </div>
  );
}

function ReplyButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" aria-label="Trả lời tin nhắn" onClick={onClick} className="flex h-11 w-11 shrink-0 items-center justify-center text-muted">
      <Reply size={18} aria-hidden />
    </button>
  );
}

function PinButton({ pinned, onClick }: { pinned: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={pinned ? 'Bỏ ghim tin nhắn' : 'Ghim tin nhắn'} aria-pressed={pinned} onClick={onClick} className="flex h-11 w-11 shrink-0 items-center justify-center text-muted">
      <Pin size={18} aria-hidden className={pinned ? 'text-brand' : undefined} />
    </button>
  );
}
