'use client';

import type { AttachmentDto, MessageDto } from '@utt/shared';
import { Paperclip, SendHorizontal, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { UploadStatus } from '@/components/ui/UploadStatus';
import { errorMessage } from '@/lib/api';
import { getDraft, saveDraft, useMe } from '@/lib/chat';
import { enqueue } from '@/lib/outbox';
import { useUpload } from '@/lib/upload';
import { PollDialog } from './PollDialog';
import { VoiceRecorder } from './VoiceRecorder';

export function Composer({
  conversationId,
  replyTo,
  onClearReply,
  onSend,
  compact,
}: {
  conversationId: string;
  replyTo: MessageDto | null;
  onClearReply: () => void;
  onSend: () => void;
  /** Cửa sổ chat nổi: ẩn nút bình chọn cho gọn. */
  compact?: boolean;
}) {
  const [text, setText] = useState(() => getDraft(conversationId).text);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Ô nhập tự cao lên theo nội dung (tối đa max-h-32 rồi cuộn), như Messenger/Zalo.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);
  const [files, setFiles] = useState<AttachmentDto[]>(() => getDraft(conversationId).files);
  const uploading = useRef(getDraft(conversationId).uploading);
  const { percent, upload, cancel } = useUpload();
  const busy = percent !== null;
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  /** Bản ghi âm gửi hỏng, giữ lại để thử lại. */
  const [unsentVoice, setUnsentVoice] = useState<{ file: File; why: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const { data: me } = useMe();
  const canSend = !!me && !busy && (text.trim().length > 0 || files.length > 0);

  useEffect(() => saveDraft(conversationId, { text, files, replyTo, uploading: uploading.current }));

  // Mở lại hội thoại còn phần soạn dở (hoặc câu soạn sẵn từ Chợ): con trỏ ở cuối để viết tiếp, tệp dở thì tải tiếp.
  useEffect(() => {
    const draft = getDraft(conversationId);
    if (draft.text) {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(draft.text.length, draft.text.length);
    }
    if (draft.uploading && me) void add(draft.uploading.file, draft.uploading.voice);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, !me]);

  useEffect(() => {
    if (replyTo) inputRef.current?.focus();
  }, [replyTo]);

  function submit() {
    if (!canSend) return;
    onSend();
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
    inputRef.current?.focus();
  }

  /** Tải một tệp lên rồi đính vào ô soạn; bản ghi âm thì gửi luôn như tin có tệp. */
  async function add(file: File, voice = false) {
    setError(null);
    setUnsentVoice(null);
    uploading.current = { file, voice };
    // Chưa biết mình là ai thì để đó, hiệu ứng ở trên tải tiếp khi có.
    if (!me) return;
    try {
      await upload([file], (att) => {
        uploading.current = null;
        if (!voice) return setFiles((f) => [...f, att]);
        onSend();
        enqueue({ userId: me.id, conversationId, body: '', replyToId: replyTo?.id ?? null, attachmentIds: [att.id] });
        onClearReply();
      });
    } catch (err) {
      // Bản ghi âm thì giữ trong `uploading`: rời hội thoại rồi quay lại sẽ tự gửi tiếp.
      if (voice) return setUnsentVoice({ file, why: errorMessage(err, '') });
      uploading.current = null;
      setError(errorMessage(err, 'Không tải được tệp lên.'));
    }
  }

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void add(file);
  }

  return (
    <div className="flex flex-col gap-2 border-t border-line bg-surface p-2">
      {replyTo && (
        <div className="flex items-center justify-between gap-2 border-l-4 border-brand pl-2 text-sm text-muted">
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
      <UploadStatus
        percent={percent}
        onCancel={() => {
          uploading.current = null;
          cancel();
        }}
      />
      {error && <ErrorNote>{error}</ErrorNote>}
      {unsentVoice && (
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <ErrorNote>Tin nhắn thoại chưa gửi được. {unsentVoice.why}</ErrorNote>
          <div className="flex">
            <button
              type="button"
              onClick={() => {
                void add(unsentVoice.file, true);
                inputRef.current?.focus();
              }}
              className="min-h-11 px-3 font-bold text-brand underline"
            >
              Thử lại
            </button>
            <button
              type="button"
              onClick={() => {
                uploading.current = null;
                setUnsentVoice(null);
                inputRef.current?.focus();
              }}
              className="min-h-11 px-3 text-ink underline"
            >
              Bỏ
            </button>
          </div>
        </div>
      )}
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
              disabled={busy || !!unsentVoice}
              className="flex size-[44px] shrink-0 items-center justify-center rounded-full text-brand hover:bg-hover disabled:opacity-40"
            >
              <Paperclip size={22} aria-hidden />
            </button>
            {!compact && <PollDialog conversationId={conversationId} />}
            <textarea
              ref={inputRef}
              aria-label="Nhập tin nhắn"
              placeholder="Nhập tin nhắn"
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(min-width: 1024px)').matches) {
                  e.preventDefault();
                  submit();
                }
              }}
              className="max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-[22px] bg-hover px-4 py-2.5 text-base text-ink placeholder:truncate"
            />
          </>
        )}
        {/* Chưa gõ gì: nút micro thay nút Gửi, như Messenger/Zalo. */}
        {recording || (!text.trim() && files.length === 0) ? (
          <VoiceRecorder
            disabled={busy || !me || !!unsentVoice}
            onRecorded={(f) => void add(f, true)}
            onRecordingChange={setRecording}
            onError={setError}
          />
        ) : (
          <button
            type="button"
            aria-label="Gửi"
            disabled={!canSend}
            onClick={submit}
            className="flex size-[44px] shrink-0 items-center justify-center rounded-full text-brand transition-transform duration-(--t-pop) hover:bg-hover active:translate-x-1 disabled:opacity-40"
          >
            <SendHorizontal size={24} aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}
