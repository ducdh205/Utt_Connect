'use client';

import type { AttachmentDto } from '@utt/shared';
import { Camera, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { announce } from '@/lib/announce';
import { errorMessage } from '@/lib/api';
import { pickImages, useUpload } from '@/lib/upload';

/** Nút máy ảnh tròn: chọn ảnh, tải lên rồi gọi `save` để đặt làm ảnh đại diện hoặc ảnh bìa. Đang tải thì là nút ngừng. */
export function ImageButton({
  kind,
  label,
  save,
  onError,
  className = '',
}: {
  kind: 'avatar' | 'cover';
  label: string;
  save: (attachmentId: string) => Promise<void>;
  onError: (m: string | null) => void;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const { percent, upload, cancel } = useUpload();
  const uploading = percent !== null;

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const { images, error } = pickImages(Array.from(e.target.files ?? []), 1, 'Chỉ chọn một ảnh.');
    e.target.value = '';
    onError(error);
    if (images.length === 0) return;
    setBusy(true);
    announce('Đang tải ảnh lên…');
    try {
      const done: AttachmentDto[] = [];
      await upload(images, (a) => done.push(a));
      if (done[0]) await save(done[0].id);
    } catch (err) {
      onError(errorMessage(err, 'Không đổi được ảnh.'));
    } finally {
      setBusy(false);
      announce('');
    }
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg"
        hidden
        onChange={(e) => void pick(e)}
        data-testid={`${kind}-input`}
      />
      <button
        type="button"
        aria-label={uploading ? 'Ngừng tải' : label}
        title={uploading ? 'Ngừng tải' : label}
        disabled={busy && !uploading}
        onClick={() => (uploading ? cancel() : input.current?.click())}
        // Cỡ nút tính bằng px: nằm đè lên ảnh nên chữ phóng to cũng không được che hết ảnh.
        className={`flex items-center justify-center gap-2 rounded-full bg-hover font-semibold text-ink ${kind === 'avatar' && !busy ? 'size-[44px]' : 'min-h-[44px] min-w-[44px] px-3'} ${className}`}
      >
        {uploading ? <X size={20} aria-hidden /> : <Camera size={20} aria-hidden />}
        {busy ? (
          <span className="text-sm whitespace-nowrap">
            {uploading && percent < 100 ? `${percent}%` : 'Đang xử lý…'}
          </span>
        ) : (
          kind === 'cover' && <span className="hidden sm:inline">Đổi ảnh bìa</span>
        )}
      </button>
    </>
  );
}
