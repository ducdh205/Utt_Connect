'use client';

import { BIO_MAX, type ProfileDto } from '@utt/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ComposerDialog } from '@/components/ui/ComposerDialog';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';

export function EditProfileDialog({
  open,
  profile,
  onClose,
  onSaved,
}: {
  open: boolean;
  profile: ProfileDto;
  onClose: () => void;
  onSaved: (p: ProfileDto) => void;
}) {
  const [bio, setBio] = useState(profile.bio ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSaved(await apiFetch<ProfileDto>('/me/profile', { method: 'PATCH', body: JSON.stringify({ bio }) }));
      onClose();
    } catch (err) {
      setError(errorMessage(err, 'Không lưu được.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ComposerDialog
      open={open}
      title="Chỉnh sửa trang cá nhân"
      onClose={onClose}
      dirty={bio !== (profile.bio ?? '')}
      onDiscard={() => setBio(profile.bio ?? '')}
      busy={busy}
      onSubmit={(e) => void submit(e)}
    >
      <p className="text-muted">Đổi ảnh đại diện và ảnh bìa bằng nút máy ảnh trên trang cá nhân.</p>
      <label className="flex flex-col gap-1">
        <span className="font-semibold text-ink">Tiểu sử</span>
        <textarea
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          maxLength={BIO_MAX}
          rows={4}
          placeholder="Mô tả về bạn"
          className="resize-none rounded-lg border border-field bg-surface px-3 py-2 text-base text-ink"
        />
        <span className="self-end text-sm text-muted">
          {bio.length}/{BIO_MAX}
        </span>
      </label>
      {error && <ErrorNote>{error}</ErrorNote>}
      <Button type="submit" busy={busy} busyLabel="Đang lưu…" className="w-full">
        Lưu
      </Button>
    </ComposerDialog>
  );
}
