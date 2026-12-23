'use client';

/* eslint-disable @next/next/no-img-element */
import {
  needsApproval,
  POST_BODY_MAX,
  POST_IMAGES_MAX,
  TOPICS,
  TOPIC_LABELS,
  type AttachmentDto,
  type PostDto,
  type SocialGroupDto,
  type Topic,
} from '@utt/shared';
import { ChevronDown, ImagePlus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { ComposerDialog } from '@/components/ui/ComposerDialog';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { useMe } from '@/lib/chat';

const IMAGE_TYPES = ['image/png', 'image/jpeg'];

/** "Tạo bài viết": chủ đề, nội dung, tối đa 4 ảnh PNG/JPEG (chọn, kéo thả hoặc dán). */
export function PostComposer({
  open,
  onClose,
  onPosted,
  pickOnOpen,
  group,
}: {
  open: boolean;
  onClose: () => void;
  onPosted: (p: PostDto) => void;
  /** Mở xong thì bật luôn hộp chọn ảnh (bấm "Ảnh" ở ô soạn bài). */
  pickOnOpen?: boolean;
  /** Đăng vào hội nhóm này thay vì bảng tin. */
  group?: SocialGroupDto;
}) {
  const { data: me } = useMe();
  const fileRef = useRef<HTMLInputElement>(null);
  const [topic, setTopic] = useState<Topic>('STUDY');
  const [body, setBody] = useState('');
  const [images, setImages] = useState<AttachmentDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<false | 'upload' | 'send'>(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (open && pickOnOpen) fileRef.current?.click();
  }, [open, pickOnOpen]);

  async function upload(files: File[]) {
    const ok = files.filter((f) => IMAGE_TYPES.includes(f.type));
    if (ok.length === 0) {
      if (files.length) setError('Chỉ nhận ảnh PNG hoặc JPEG.');
      return;
    }
    if (images.length + ok.length > POST_IMAGES_MAX) {
      setError(`Mỗi bài tối đa ${POST_IMAGES_MAX} ảnh.`);
      return;
    }
    setBusy('upload');
    setError(null);
    try {
      const uploaded: AttachmentDto[] = [];
      for (const file of ok) {
        const form = new FormData();
        form.append('file', file);
        uploaded.push(await apiFetch<AttachmentDto>('/uploads', { method: 'POST', body: form }));
      }
      setImages((l) => [...l, ...uploaded]);
    } catch (err) {
      setError(errorMessage(err, 'Không tải được ảnh lên.'));
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !body.trim()) return;
    setBusy('send');
    setError(null);
    try {
      const post = await apiFetch<PostDto>(group ? `/groups/${group.id}/posts` : '/posts', {
        method: 'POST',
        body: JSON.stringify({ topic, body, imageIds: images.map((i) => i.id) }),
      });
      setBody('');
      setImages([]);
      onPosted(post);
      onClose();
    } catch (err) {
      setError(errorMessage(err, 'Không đăng được bài.'));
    } finally {
      setBusy(false);
    }
  }

  const firstName = me?.name.trim().split(/\s+/).pop() ?? 'bạn';

  return (
    <ComposerDialog
      open={open}
      title="Tạo bài viết"
      onClose={onClose}
      dirty={!!body.trim() || images.length > 0}
      busy={!!busy}
      onSubmit={(e) => void submit(e)}
    >
      <div className="flex items-center gap-2">
        {me && <Avatar name={me.name} id={me.id} src={me.avatarUrl} size="md" />}
        <div className="flex flex-col">
          <span className="font-semibold text-ink">{me?.name}</span>
          <label className="relative inline-flex w-fit items-center rounded-lg bg-hover pr-6 text-sm font-semibold text-ink focus-within:ring-2 focus-within:ring-info">
            <span className="sr-only">Chủ đề</span>
            <select
              aria-label="Chủ đề"
              value={topic}
              onChange={(e) => setTopic(e.target.value as Topic)}
              className="min-h-7 appearance-none bg-transparent py-0.5 pl-2 text-sm font-semibold text-ink focus:outline-none"
            >
              {TOPICS.map((t) => (
                <option key={t} value={t}>
                  {TOPIC_LABELS[t]}
                </option>
              ))}
            </select>
            <ChevronDown size={14} aria-hidden className="pointer-events-none absolute right-1.5" />
          </label>
        </div>
      </div>
      {group && (
        <p className="text-sm break-words text-muted">
          Đăng vào nhóm <strong className="text-ink">{group.name}</strong>
          {needsApproval(group.approvePosts, group.myRole) && '. Bài sẽ chờ trưởng hoặc phó nhóm duyệt rồi mới hiện.'}
        </p>
      )}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void upload(Array.from(e.dataTransfer.files));
        }}
        className={`flex flex-col gap-3 rounded-lg ${dragging ? 'outline-2 outline-dashed outline-info' : ''}`}
      >
        <textarea
          aria-label="Nội dung"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.files);
            if (files.length) {
              e.preventDefault();
              void upload(files);
            }
          }}
          maxLength={POST_BODY_MAX}
          rows={images.length ? 3 : 6}
          placeholder={`${firstName} ơi, bạn đang nghĩ gì thế?`}
          className={`w-full resize-none border-b-2 border-line bg-transparent text-ink placeholder:text-muted focus:border-info focus:outline-none ${body.length < 85 && images.length === 0 ? 'text-2xl' : 'text-base'}`}
        />
        {images.length > 0 && (
          <ul
            className={`grid gap-1 overflow-hidden rounded-lg border border-line p-1 ${images.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}
          >
            {images.map((img) => (
              <li key={img.id} className="relative">
                <img
                  src={`/api/attachments/${img.id}/content`}
                  alt={img.name}
                  className={`w-full rounded-lg object-cover ${images.length === 1 ? 'max-h-72' : 'aspect-square'}`}
                />
                <button
                  type="button"
                  aria-label={`Bỏ ảnh ${img.name}`}
                  onClick={() => setImages((l) => l.filter((x) => x.id !== img.id))}
                  className="absolute top-1 right-1 flex h-9 w-9 items-center justify-center rounded-full bg-surface text-ink"
                >
                  <X size={18} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          void upload(files);
        }}
        data-testid="post-images"
      />
      <div className="flex items-center justify-between rounded-lg border border-line px-3 py-1">
        <span className="font-semibold text-ink">Thêm vào bài viết của bạn</span>
        <button
          type="button"
          aria-label={`Thêm ảnh (${images.length}/${POST_IMAGES_MAX})`}
          title="Ảnh"
          onClick={() => fileRef.current?.click()}
          disabled={!!busy || images.length >= POST_IMAGES_MAX}
          className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-hover disabled:opacity-50"
        >
          <ImagePlus size={24} aria-hidden className="text-av4" />
        </button>
      </div>
      <Button
        type="submit"
        busy={busy === 'send'}
        busyLabel="Đang đăng…"
        disabled={!!busy || !body.trim()}
        className="w-full"
      >
        Đăng
      </Button>
    </ComposerDialog>
  );
}
