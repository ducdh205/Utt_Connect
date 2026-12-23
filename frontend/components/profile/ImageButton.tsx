'use client';

import { Camera } from 'lucide-react';
import { useRef, useState } from 'react';
import { announce } from '@/lib/announce';
import { errorMessage } from '@/lib/api';
import { useUpload } from '@/lib/upload';

/** Nút máy ảnh tròn: chọn ảnh, tải lên rồi gọi `save` để đặt làm ảnh đại diện hoặc ảnh bìa. */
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
  const { percent, upload } = useUpload();

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    onError(null);
    announce('Đang tải ảnh lên…');
    try {
      const [att] = await upload([file]);
      await save(att.id);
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
        aria-label={label}
        title={label}
        disabled={busy}
        onClick={() => input.current?.click()}
        className={`flex items-center gap-2 rounded-full bg-hover font-semibold text-ink ${kind === 'avatar' && !busy ? 'h-11 w-11 justify-center' : 'min-h-11 px-3'} ${className}`}
      >
        <Camera size={20} aria-hidden />
        {busy ? (
          <span className="text-sm whitespace-nowrap">
            {percent !== null && percent < 100 ? `${percent}%` : 'Đang xử lý…'}
          </span>
        ) : (
          kind === 'cover' && <span className="hidden sm:inline">Đổi ảnh bìa</span>
        )}
      </button>
    </>
  );
}
