'use client';

import {
  CLASSIFIED_KIND_LABELS,
  CLASSIFIED_TITLE_MAX,
  COMMUNITY_BODY_MAX,
  STUDY_KIND_LABELS,
  type ClassifiedKind,
  type StudyKind,
} from '@utt/shared';
import { X } from 'lucide-react';
import { useState } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { useModalDialog } from '@/lib/dialog';

export interface CourseOption {
  id: string;
  code: string;
  name: string;
}

export type ComposerKind = { type: 'study'; kind: StudyKind } | { type: 'classified'; kind: ClassifiedKind };

/** Đăng bài trong <dialog> gốc: bài bạn học, gia sư (nội dung, môn tùy chọn) hoặc rao vặt (tiêu đề, nội dung). */
export function PostComposer({
  open,
  target,
  courses,
  onClose,
  onCreated,
}: {
  open: boolean;
  target: ComposerKind;
  courses: CourseOption[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [courseId, setCourseId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const label = target.type === 'study' ? STUDY_KIND_LABELS[target.kind] : CLASSIFIED_KIND_LABELS[target.kind];

  const ref = useModalDialog(open);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (target.type === 'study') {
        await apiFetch('/community/study-posts', {
          method: 'POST',
          body: JSON.stringify({ kind: target.kind, body, courseId: courseId || undefined }),
        });
      } else {
        await apiFetch('/community/classifieds', {
          method: 'POST',
          body: JSON.stringify({ kind: target.kind, title, body }),
        });
      }
      setTitle('');
      setBody('');
      setCourseId('');
      onCreated();
      ref.current?.close();
    } catch (err) {
      setError(errorMessage(err, 'Không đăng được bài.'));
    } finally {
      setBusy(false);
    }
  }

  const heading = `Đăng bài: ${label}`;
  return (
    <dialog
      ref={ref}
      aria-label={heading}
      onClose={onClose}
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      className="m-0 w-full max-w-none overflow-y-auto bg-surface p-0 text-ink backdrop:bg-surface/70 max-lg:h-dvh max-lg:max-h-none lg:m-auto lg:max-h-[90dvh] lg:max-w-[500px] lg:rounded-lg lg:shadow-[0_12px_28px_rgb(0_0_0/0.2)]"
    >
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3 p-4">
        <div className="flex items-center justify-between">
          <p className="text-xl font-bold text-ink">{heading}</p>
          <button
            type="button"
            aria-label="Đóng"
            onClick={() => ref.current?.close()}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-hover text-muted"
          >
            <X size={22} aria-hidden />
          </button>
        </div>
        {target.type === 'classified' && (
          <label className="flex flex-col gap-1">
            <span className="font-bold">Tiêu đề</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={CLASSIFIED_TITLE_MAX}
              required
              className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base"
            />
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
            className="rounded-lg border border-line bg-surface p-3 text-base"
          />
        </label>
        {target.type === 'study' && (
          <label className="flex flex-col gap-1">
            <span className="font-bold">Môn học (tùy chọn)</span>
            <select
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base"
            >
              <option value="">Không thuộc môn nào</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} - {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
        <button
          type="submit"
          disabled={busy || !body.trim() || (target.type === 'classified' && !title.trim())}
          className="min-h-11 self-end rounded-lg bg-accent px-6 font-bold text-on-accent disabled:opacity-50"
        >
          Đăng bài
        </button>
      </form>
    </dialog>
  );
}
