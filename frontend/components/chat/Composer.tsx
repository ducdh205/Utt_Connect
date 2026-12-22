'use client';

import type { AttachmentDto, MessageDto } from '@utt/shared';
import { Paperclip, Send, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { takeDraft, useMe } from '@/lib/chat';
import { enqueue } from '@/lib/outbox';
import { PollDialog } from './PollDialog';
import { VoiceRecorder } from './VoiceRecorder';

export function Composer({
  conversationId,
  replyTo,
  onClearReply,
  compact,
}: {
  conversationId: string;
  replyTo: MessageDto | null;
  onClearReply: () => void;
  /** Cửa sổ chat nổi: ẩn nút bình chọn cho gọn. */
  compact?: boolean;
}) {
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Nháp soạn sẵn (ví dụ "Nhắn người bán" ở Chợ): lấy một lần khi mở hội thoại, đặt con trỏ ở cuối để sửa tiếp.
  useEffect(() => {
    const draft = takeDraft(conversationId);
    if (!draft) return;
    setText(draft);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      el?.focus();
      el?.setSelectionRange(draft.length, draft.length);
    });
  }, [conversationId]);

  // Ô nhập tự cao lên theo nội dung (tối đa max-h-32 rồi cuộn), như Messenger/Zalo.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);
  const [files, setFiles] = useState<AttachmentDto[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const { data: me } = useMe();
  const canSend = !!me && !busy && (text.trim().length > 0 || files.length > 0);

  function submit() {
    if (!canSend) return;
    if (!me) return;
    enqueue({
      userId: me.id,
      conversationId,
      body: text,
      replyToId: replyTo?.id ?? null,
      attachmentIds: files.map((f) => f.id),
    });
    setText('');
    setFiles([]);
    setError(null);
    onClearReply();
  }

  /** Gửi bản ghi âm ngay khi ghi xong: tải lên rồi xếp vào hàng đợi gửi như tin có tệp. */
  async function sendVoice(file: File) {
    if (!me) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const att = await apiFetch<AttachmentDto>('/uploads', { method: 'POST', body: form });
      enqueue({ userId: me.id, conversationId, body: '', replyToId: replyTo?.id ?? null, attachmentIds: [att.id] });
      onClearReply();
    } catch (err) {
      setError(errorMessage(err, 'Không gửi được tin nhắn thoại.'));
    } finally {
      setBusy(false);
    }
  }

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const att = await apiFetch<AttachmentDto>('/uploads', { method: 'POST', body: form });
      setFiles((f) => [...f, att]);
    } catch (err) {
      setError(errorMessage(err, 'Không tải được tệp lên.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 bg-surface p-2">
      {replyTo && (
        <div className="flex items-center justify-between gap-2 border-l-4 border-accent pl-2 text-sm text-muted">
          <span className="truncate">
            Trả lời {replyTo.sender.name}: {replyTo.body || '[Tệp đính kèm]'}
          </span>
          <button
            type="button"
            aria-label="Bỏ trả lời"
            onClick={onClearReply}
            className="flex h-11 w-11 shrink-0 items-center justify-center"
          >
            <X size={18} aria-hidden />
          </button>
        </div>
      )}
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2 text-sm">
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-1 rounded-lg bg-hover px-2">
              <span className="max-w-40 truncate">{f.name}</span>
              <button
                type="button"
                aria-label={`Bỏ ${f.name}`}
                onClick={() => setFiles((l) => l.filter((x) => x.id !== f.id))}
                className="flex h-11 w-11 items-center justify-center"
              >
                <X size={16} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      {/* Không bọc bằng <form>: PollDialog có <form> riêng, form lồng form làm lệch hydrate (React #418) và nút
          "Đăng bình chọn" không chạy. Gửi bằng nút Gửi, hoặc Enter ở màn rộng. */}
      <div className="flex items-end gap-1">
        <input ref={fileRef} type="file" hidden onChange={pick} data-testid="file-input" />
        {!recording && (
          <>
            <button
              type="button"
              aria-label="Đính kèm tệp"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-brand hover:bg-hover"
            >
              <Paperclip size={22} aria-hidden />
            </button>
            {!compact && <PollDialog conversationId={conversationId} />}
            <textarea
              ref={inputRef}
              aria-label="Nhập tin nhắn"
              placeholder="Aa"
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(min-width: 1024px)').matches) {
                  e.preventDefault();
                  submit();
                }
              }}
              className="max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-[22px] bg-hover px-4 py-2.5 text-base text-ink placeholder:text-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-info"
            />
          </>
        )}
        {/* Chưa gõ gì: nút micro thay nút Gửi, như Messenger/Zalo. */}
        {recording || (!text.trim() && files.length === 0) ? (
          <VoiceRecorder
            disabled={busy || !me}
            onRecorded={(f) => void sendVoice(f)}
            onRecordingChange={setRecording}
            onError={setError}
          />
        ) : (
          <button
            type="button"
            aria-label="Gửi"
            disabled={!canSend}
            onClick={submit}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent disabled:opacity-40"
          >
            <Send size={22} aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}
