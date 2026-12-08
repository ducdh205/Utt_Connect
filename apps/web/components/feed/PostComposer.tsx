'use client';

import { POST_BODY_MAX, POST_IMAGES_MAX, TOPICS, TOPIC_LABELS, type AttachmentDto, type PostDto, type Topic } from '@utt/shared';
import { ImagePlus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { ApiError, apiFetch } from '@/lib/api';

/** Trình soạn bài trong dialog dạng bảng trượt: chủ đề, nội dung, tối đa 4 ảnh PNG/JPEG. */
export function PostComposer({ open, onClose, onPosted }: { open: boolean; onClose: () => void; onPosted: (p: PostDto) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [topic, setTopic] = useState<Topic>('STUDY');
  const [body, setBody] = useState('');
  const [images, setImages] = useState<AttachmentDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    if (images.length + files.length > POST_IMAGES_MAX) {
      setError(`Mỗi bài tối đa ${POST_IMAGES_MAX} ảnh.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const uploaded: AttachmentDto[] = [];
      for (const file of files) {
        const form = new FormData();
        form.append('file', file);
        uploaded.push(await apiFetch<AttachmentDto>('/uploads', { method: 'POST', body: form }));
      }
      setImages((l) => [...l, ...uploaded]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không tải được ảnh lên.');
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !body.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const post = await apiFetch<PostDto>('/posts', { method: 'POST', body: JSON.stringify({ topic, body, imageIds: images.map((i) => i.id) }) });
      setBody('');
      setImages([]);
      onPosted(post);
      ref.current?.close();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không đăng được bài.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      aria-label="Soạn bài viết"
      onClose={onClose}
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      className="m-0 mt-auto max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-2xl bg-surface p-0 text-ink backdrop:bg-ink/50 lg:m-auto lg:max-w-md lg:rounded-2xl"
    >
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3 p-4">
        <div className="flex items-center justify-between">
          <p className="text-lg font-bold text-brand">Soạn bài viết</p>
          <button type="button" aria-label="Đóng" onClick={() => ref.current?.close()} className="-mr-2 flex h-11 w-11 items-center justify-center">
            <X size={22} aria-hidden />
          </button>
        </div>
        <label className="flex flex-col gap-1">
          <span className="font-bold text-ink">Chủ đề</span>
          <select value={topic} onChange={(e) => setTopic(e.target.value as Topic)} className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base text-ink">
            {TOPICS.map((t) => (
              <option key={t} value={t}>
                {TOPIC_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-bold text-ink">Nội dung</span>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={POST_BODY_MAX}
            rows={5}
            placeholder="Bạn muốn chia sẻ điều gì?"
            className="rounded-lg border border-line bg-surface px-3 py-2 text-base text-ink"
          />
        </label>
        {images.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {images.map((img) => (
              <li key={img.id} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/attachments/${img.id}/content`} alt={img.name} className="h-20 w-20 rounded-lg border border-line object-cover" />
                <button
                  type="button"
                  aria-label={`Bỏ ảnh ${img.name}`}
                  onClick={() => setImages((l) => l.filter((x) => x.id !== img.id))}
                  className="absolute -top-3 -right-3 flex h-11 w-11 items-center justify-center"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-surface">
                    <X size={14} aria-hidden />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
        <input ref={fileRef} type="file" accept="image/png,image/jpeg" multiple hidden onChange={(e) => void pick(e)} data-testid="post-images" />
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy || images.length >= POST_IMAGES_MAX}
            className="flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 text-ink disabled:opacity-50"
          >
            <ImagePlus size={20} aria-hidden className="text-brand" />
            Thêm ảnh ({images.length}/{POST_IMAGES_MAX})
          </button>
          <button type="submit" disabled={busy || !body.trim()} className="min-h-11 rounded-lg bg-accent px-6 font-bold text-brand disabled:opacity-50">
            Đăng
          </button>
        </div>
      </form>
    </dialog>
  );
}
