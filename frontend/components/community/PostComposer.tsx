'use client';

import {
  COMMUNITY_BODY_MAX,
  COMMUNITY_KIND_LABELS,
  COMMUNITY_RULES,
  COMMUNITY_SIDE_LABEL,
  COMMUNITY_SIDES,
} from '@utt/shared';
import { X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { useModalDialog } from '@/lib/dialog';

/** Đăng bài Bạn học, Gia sư trong <dialog> gốc. Bản tạm: CommunityForm sẽ thay, đăng được cả sáu mục. */
export function PostComposer({
  open,
  kind,
  onClose,
  onCreated,
}: {
  open: boolean;
  kind: 'STUDY_BUDDY' | 'TUTOR';
  onClose: () => void;
  onCreated: () => void;
}) {
  const [side, setSide] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { sides } = COMMUNITY_RULES[kind];

  const ref = useModalDialog(open);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/community/posts', { method: 'POST', body: JSON.stringify({ kind, body, side }) });
      setSide('');
      setBody('');
      onCreated();
      ref.current?.close();
    } catch (err) {
      setError(errorMessage(err, 'Không đăng được bài.'));
    } finally {
      setBusy(false);
    }
  }

  const heading = `Đăng bài: ${COMMUNITY_KIND_LABELS[kind]}`;
  return (
    <dialog ref={ref} aria-label={heading} onClose={onClose} className="modal modal-full">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <p className="text-xl font-bold text-ink">{heading}</p>
          <button
            type="button"
            aria-label="Đóng"
            disabled={busy}
            onClick={() => ref.current?.close()}
            className="flex size-[44px] items-center justify-center rounded-full bg-hover text-muted"
          >
            <X size={22} aria-hidden />
          </button>
        </div>
        {sides && (
          <label className="flex flex-col gap-1">
            <span className="font-bold">{COMMUNITY_SIDE_LABEL}</span>
            <select
              value={side}
              onChange={(e) => setSide(e.target.value)}
              required
              className="min-h-11 rounded-lg border border-field bg-surface px-3 text-base"
            >
              <option value="">Chọn một bên</option>
              {COMMUNITY_SIDES.map((s) => (
                <option key={s} value={s}>
                  {sides[s]}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1">
          <span className="font-bold">Nội dung</span>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={COMMUNITY_BODY_MAX}
            required
            rows={5}
            className="rounded-lg border border-field bg-surface p-3 text-base"
          />
        </label>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button type="submit" busy={busy} busyLabel="Đang đăng…" disabled={!body.trim()} className="self-end">
          Đăng bài
        </Button>
      </form>
    </dialog>
  );
}
