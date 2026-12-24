import { attachmentUrl, type AttachmentDto } from '@utt/shared';
import { Paperclip } from 'lucide-react';

/** Tab chứa ghi âm bị ẩn, hoặc tin bị gỡ: dừng phát vì không còn nút dừng. */
const stopWhenGone = (el: HTMLAudioElement | null) => () => el?.pause();

/** Tệp đính kèm của một tin: ghi âm nghe tại chỗ, ảnh hiện luôn, tệp khác bấm để tải về. */
export function Attachments({ items }: { items: AttachmentDto[] }) {
  return items.map((a) =>
    a.mime.startsWith('audio/') ? (
      <audio
        key={a.id}
        ref={stopWhenGone}
        controls
        preload="metadata"
        src={attachmentUrl(a.id)}
        aria-label="Tin nhắn thoại"
        className="mt-1 block h-10 w-60 max-w-full"
      />
    ) : a.mime.startsWith('image/') ? (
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
  );
}
