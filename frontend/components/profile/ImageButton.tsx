'use client';

import { type AttachmentDto, type ProfileDto } from '@utt/shared';
import { Camera } from 'lucide-react';
import { useRef, useState } from 'react';
import { apiFetch, errorMessage } from '@/lib/api';

/** Nút máy ảnh tròn: chọn ảnh, tải lên, đặt làm ảnh đại diện hoặc ảnh bìa. */
export function ImageButton({
  kind,
  label,
  onSaved,
  onError,
  className = '',
}: {
  kind: 'avatar' | 'cover';
  label: string;
  onSaved: (p: ProfileDto) => void;
  onError: (m: string | null) => void;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    onError(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const att = await apiFetch<AttachmentDto>('/uploads', { method: 'POST', body: form });
      onSaved(
        await apiFetch<ProfileDto>('/me/profile', {
          method: 'PATCH',
          body: JSON.stringify(kind === 'avatar' ? { avatarId: att.id } : { coverId: att.id }),
        }),
      );
    } catch (err) {
      onError(errorMessage(err, 'Không đổi được ảnh.'));
    } finally {
      setBusy(false);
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
        className={`flex items-center gap-2 rounded-full bg-hover font-semibold text-ink shadow disabled:opacity-60 ${kind === 'avatar' ? 'h-10 w-10 justify-center' : 'min-h-10 px-3'} ${className}`}
      >
        <Camera size={20} aria-hidden />
        {kind === 'cover' && <span className="hidden sm:inline">{busy ? 'Đang tải...' : 'Đổi ảnh bìa'}</span>}
      </button>
    </>
  );
}
