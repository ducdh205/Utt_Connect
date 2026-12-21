'use client';

import { attachmentUrl, type MessageDto } from '@utt/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Forward, Paperclip, Pin, Reply } from 'lucide-react';
import { useState } from 'react';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { Avatar } from '@/components/ui/Avatar';
import { apiFetch, errorMessage } from '@/lib/api';
import { patchInThread } from '@/lib/chat';
import { formatDateTime, formatTime } from '@/lib/time';
import { ForwardButton } from './ForwardDialog';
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
  onReply: (m: MessageDto) => void;
  /** Giảng viên hoặc lớp trưởng của lớp: hiện nút ghim. */
  canPin?: boolean;
  onTogglePin?: (m: MessageDto) => void;
  /** Hội thoại thuộc một lớp: tin của mình có menu lưu thành câu hỏi / lưu tệp. */
  inClass?: boolean;
  group?: GroupPos;
  /** Dòng "đã gửi ✓" dưới tin cuối cùng của mình. */
  showStatus?: boolean;
}

const isImage = (mime: string) => mime.startsWith('image/');
const isAudio = (mime: string) => mime.startsWith('audio/');

/** Bo góc kiểu bong bóng: góc phía người gửi nhỏ lại ở giữa cụm. */
function radius(mine: boolean, g: GroupPos): string {
  const top = g === 'middle' || g === 'last' ? (mine ? 'rounded-tr-md' : 'rounded-tl-md') : '';
  const bottom = g === 'first' || g === 'middle' ? (mine ? 'rounded-br-md' : 'rounded-bl-md') : '';
  return `rounded-[18px] ${top} ${bottom}`;
}

export function MessageBubble({ message, mine, showSender, replyTo, onReply, canPin, onTogglePin, inClass, group = 'single', showStatus }: BubbleProps) {
  const [editing, setEditing] = useState(false);
  const pinButton = canPin && onTogglePin && <PinButton pinned={!!message.pinnedAt} onClick={() => onTogglePin(message)} />;
  const startsGroup = group === 'single' || group === 'first';
  const endsGroup = group === 'single' || group === 'last';
  const avatarSlot = !mine && (
    <span className="w-7 shrink-0 self-end">
      {endsGroup && <Avatar name={message.sender.name} id={message.sender.id} src={message.sender.avatarUrl} size="xs" />}
    </span>
  );
  const sender = showSender && !mine && startsGroup && <span className="pl-10 text-xs text-muted">{message.sender.name}</span>;
  const time = <span className="sr-only">{formatTime(message.createdAt)}</span>;

  if (message.pollId) {
    return (
      <div data-testid="message" className={`group flex flex-col ${mine ? 'items-end' : 'items-start'} ${startsGroup ? 'mt-2' : ''}`}>
        {sender}
        <div className="flex w-full items-end gap-1">
          {avatarSlot}
          <PollCard pollId={message.pollId} />
          {pinButton}
        </div>
        <span className="px-1 text-xs text-muted">{formatTime(message.createdAt)}</span>
      </div>
    );
  }
  // Nút thao tác hiện khi rê chuột, hoặc khi chạm vào tin trên điện thoại (bong bóng nhận focus). Vẫn bấm được bằng bàn phím.
  const actions = 'flex shrink-0 items-center opacity-0 group-focus-within:opacity-100 group-hover:opacity-100';
  return (
    <div data-testid="message" className={`group flex flex-col ${mine ? 'items-end' : 'items-start'} ${startsGroup ? 'mt-2' : ''}`}>
      {sender}
      <div className={`flex w-full items-end gap-1 ${mine ? 'justify-end' : ''}`}>
        {avatarSlot}
        {mine && (
          <span className={actions}>
            {pinButton}
            <MessageMenu message={message} inClass={inClass} onEdit={() => setEditing(true)} />
            <ForwardButton message={message} />
            <ReplyButton onClick={() => onReply(message)} />
          </span>
        )}
        <div
          title={formatTime(message.createdAt)}
          tabIndex={0}
          className={`${radius(mine, group)} min-w-0 max-w-[75%] px-3 py-2 focus:outline-none focus-visible:outline-2 focus-visible:outline-info lg:max-w-[65%] break-words whitespace-pre-wrap ${mine ? 'bg-brand text-on-brand' : 'bg-hover text-ink'}`}
        >
          {message.forwarded && (
            <span className={`mb-0.5 flex items-center gap-1 text-xs italic ${mine ? 'text-on-brand/80' : 'text-muted'}`}>
              <Forward size={12} aria-hidden /> Đã chuyển tiếp
            </span>
          )}
          {replyTo && (
            <p className={`mb-1 truncate border-l-4 border-accent pl-2 text-sm ${mine ? 'text-on-brand' : 'text-muted'}`}>
              {replyTo.sender.name}: {replyTo.body || '[Tệp đính kèm]'}
            </p>
          )}
          {editing ? <EditBox message={message} onDone={() => setEditing(false)} /> : message.body}
          {message.editedAt && !editing && (
            <span title={`Sửa lúc ${formatDateTime(message.editedAt)}`} className={`ml-1 text-xs ${mine ? 'text-on-brand/70' : 'text-muted'}`}>
              (đã chỉnh sửa)
            </span>
          )}
          {time}
          {message.attachments.map((a) =>
            isAudio(a.mime) ? (
              <audio key={a.id} controls preload="metadata" src={attachmentUrl(a.id)} aria-label="Tin nhắn thoại" className="mt-1 block h-10 w-60 max-w-full" />
            ) : isImage(a.mime) ? (
              <a key={a.id} href={attachmentUrl(a.id)} target="_blank" rel="noreferrer" className="mt-1 block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={attachmentUrl(a.id)} alt={a.name} className="max-h-60 rounded-lg" />
              </a>
            ) : (
              <a key={a.id} href={attachmentUrl(a.id)} download={a.name} className="mt-1 flex min-h-11 items-center gap-2 underline">
                <Paperclip size={18} aria-hidden />
                <span className="truncate">{a.name}</span>
              </a>
            ),
          )}
        </div>
        {!mine && (
          <span className={actions}>
            <ReplyButton onClick={() => onReply(message)} />
            <ForwardButton message={message} />
            {pinButton}
            <SafetyMenu targetType="MESSAGE" targetId={message.id} noun="tin nhắn" block={{ userId: message.sender.id, name: message.sender.name }} />
          </span>
        )}
      </div>
      {message.pinnedAt && (
        <span className={`flex items-center gap-1 px-1 text-xs text-brand ${mine ? '' : 'pl-10'}`}>
          <Pin size={12} aria-hidden />
          Đã ghim
        </span>
      )}
      {mine && showStatus && <ReadStatus message={message} />}
    </div>
  );
}

/** Sửa tin ngay trong bong bóng: Enter để lưu (Shift+Enter xuống dòng), Escape để hủy. */
function EditBox({ message, onDone }: { message: MessageDto; onDone: () => void }) {
  const qc = useQueryClient();
  const [text, setText] = useState(message.body);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (busy) return;
    if (text.trim() === message.body.trim()) return onDone();
    setBusy(true);
    setError(null);
    try {
      const m = await apiFetch<MessageDto>(`/messages/${message.id}`, { method: 'PATCH', body: JSON.stringify({ body: text }) });
      patchInThread(qc, m.conversationId, m.id, { body: m.body, editedAt: m.editedAt });
      onDone();
    } catch (e) {
      setError(errorMessage(e, 'Không sửa được tin nhắn.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="flex min-w-56 flex-col gap-1">
      <textarea
        aria-label="Sửa tin nhắn"
        autoFocus
        value={text}
        rows={Math.min(6, Math.max(2, text.split('\n').length))}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onDone();
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void save();
          }
        }}
        className="w-full resize-none rounded-lg bg-surface px-2 py-1 text-base text-ink focus:outline-none"
      />
      {error && <span role="alert" className="text-sm text-on-brand">{error}</span>}
      <span className="flex justify-end gap-2 text-sm">
        <button type="button" onClick={onDone} className="min-h-9 rounded-md px-3 font-semibold underline">
          Hủy
        </button>
        <button type="button" disabled={busy || (!text.trim() && message.attachments.length === 0)} onClick={() => void save()} className="min-h-9 rounded-md bg-accent px-3 font-bold text-on-accent disabled:opacity-50">
          Lưu
        </button>
      </span>
    </span>
  );
}

function ReplyButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" aria-label="Trả lời tin nhắn" onClick={onClick} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-hover">
      <Reply size={18} aria-hidden />
    </button>
  );
}

function PinButton({ pinned, onClick }: { pinned: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={pinned ? 'Bỏ ghim tin nhắn' : 'Ghim tin nhắn'} aria-pressed={pinned} onClick={onClick} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-hover">
      <Pin size={18} aria-hidden className={pinned ? 'text-brand' : undefined} />
    </button>
  );
}
