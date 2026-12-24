'use client';

import { Mic, Send, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

/** Ghi âm tối đa bấy nhiêu giây thì tự dừng và gửi. */
const MAX_SECONDS = 120;

/** Định dạng trình duyệt ghi được, kèm đuôi tệp để máy chủ nhận đúng loại (Safari chỉ ghi MP4 → .m4a). */
function pickFormat(): { mime: string; ext: string } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const [mime, ext] of [
    ['audio/webm;codecs=opus', 'webm'],
    ['audio/webm', 'webm'],
    ['audio/ogg;codecs=opus', 'ogg'],
    ['audio/mp4', 'm4a'],
  ] as const) {
    if (MediaRecorder.isTypeSupported(mime)) return { mime, ext };
  }
  return null;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Tin nhắn thoại như Messenger/Zalo: bấm micro để ghi, bấm Gửi để gửi, thùng rác để bỏ.
 * Khi đang ghi, `onRecordingChange(true)` để ô soạn ẩn ô nhập chữ.
 */
export function VoiceRecorder({
  disabled,
  onRecorded,
  onRecordingChange,
  onError,
}: {
  disabled?: boolean;
  onRecorded: (file: File) => void;
  onRecordingChange: (recording: boolean) => void;
  onError: (message: string) => void;
}) {
  const [seconds, setSeconds] = useState<number | null>(null);
  const wasRecording = useRef(false);
  const mic = useRef<HTMLButtonElement>(null);
  const rec = useRef<{
    recorder: MediaRecorder;
    stream: MediaStream;
    chunks: Blob[];
    send: boolean;
    ext: string;
  } | null>(null);

  useEffect(() => {
    if (seconds === null) return;
    if (seconds >= MAX_SECONDS) {
      stop(true);
      return;
    }
    const t = setTimeout(() => setSeconds((s) => (s === null ? s : s + 1)), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds]);

  // Bấm Gửi hay Bỏ thì hai nút đó mất đi: tiêu điểm về nút micro.
  useEffect(() => {
    if (seconds === null && wasRecording.current && document.activeElement === document.body) mic.current?.focus();
    wasRecording.current = seconds !== null;
  }, [seconds]);

  // Rời trang khi đang ghi: tắt micro, không gửi.
  useEffect(() => () => stop(false), []); // eslint-disable-line react-hooks/exhaustive-deps

  async function start() {
    const format = pickFormat();
    if (!format || !navigator.mediaDevices?.getUserMedia) {
      onError('Trình duyệt này chưa hỗ trợ ghi âm.');
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      onError('Chưa được phép dùng micro. Hãy cho phép trong cài đặt trình duyệt rồi thử lại.');
      return;
    }
    const recorder = new MediaRecorder(stream, { mimeType: format.mime });
    const state = { recorder, stream, chunks: [] as Blob[], send: false, ext: format.ext };
    recorder.ondataavailable = (e) => e.data.size > 0 && state.chunks.push(e.data);
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      if (state.send && state.chunks.length) {
        const blob = new Blob(state.chunks, { type: format.mime.split(';')[0] });
        onRecorded(new File([blob], `voice-${Date.now()}.${state.ext}`, { type: blob.type }));
      }
    };
    rec.current = state;
    recorder.start();
    setSeconds(0);
    onRecordingChange(true);
  }

  function stop(send: boolean) {
    const r = rec.current;
    rec.current = null;
    if (r) {
      r.send = send;
      if (r.recorder.state !== 'inactive') r.recorder.stop();
      else r.stream.getTracks().forEach((t) => t.stop());
    }
    setSeconds(null);
    onRecordingChange(false);
  }

  if (seconds === null) {
    return (
      <button
        ref={mic}
        type="button"
        aria-label="Ghi âm tin nhắn thoại"
        // Đang tải lên cũng không dùng `disabled`, để nút giữ được tiêu điểm.
        aria-disabled={disabled}
        onClick={() => !disabled && void start()}
        className="flex size-[44px] shrink-0 items-center justify-center rounded-full text-brand hover:bg-hover aria-disabled:opacity-40"
      >
        <Mic size={22} aria-hidden />
      </button>
    );
  }
  return (
    <div
      role="group"
      aria-label="Đang ghi âm"
      className="flex min-h-11 flex-1 items-center gap-2 rounded-[22px] bg-brand-soft"
    >
      <button
        type="button"
        aria-label="Bỏ bản ghi âm"
        onClick={() => stop(false)}
        className="flex size-[44px] shrink-0 items-center justify-center rounded-full text-brand hover:bg-surface"
      >
        <Trash2 size={18} aria-hidden />
      </button>
      <span aria-hidden className="h-2.5 w-2.5 animate-pulse rounded-full bg-accent" />
      <span className="flex-1 font-semibold text-brand tabular-nums" aria-live="off">
        Đang ghi {mmss(seconds)} / {mmss(MAX_SECONDS)}
      </span>
      <button
        type="button"
        aria-label="Gửi tin nhắn thoại"
        onClick={() => stop(true)}
        className="flex size-[44px] shrink-0 items-center justify-center rounded-full bg-accent text-on-accent"
      >
        <Send size={18} aria-hidden />
      </button>
    </div>
  );
}
