'use client';

import { type RefObject, useRef, useState } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';

const ACCEPT = '.pdf,.docx,.pptx,.xlsx,.png,.jpg,.jpeg';

/** Hộp tải tài liệu lên. Nơi dùng mở bằng `dialogRef.current.showModal()`. */
export function UploadDialog({
  dialogRef,
  courseId,
  sectionId,
  onUploaded,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  courseId: string;
  sectionId?: string;
  onUploaded: () => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const file = data.get('file');
    if (!(file instanceof File) || file.size === 0) {
      setError('Hãy chọn tệp để tải lên.');
      return;
    }
    const body = new FormData();
    body.set('file', file);
    body.set('title', String(data.get('title') ?? ''));
    body.set('visibility', String(data.get('visibility') ?? 'SECTION'));
    body.set('courseId', courseId);
    if (sectionId) body.set('sectionId', sectionId);
    setUploading(true);
    setError(null);
    try {
      await apiFetch('/documents', { method: 'POST', body });
      dialogRef.current?.close();
      formRef.current?.reset();
      await onUploaded();
    } catch (err) {
      setError(errorMessage(err, 'Không tải được tệp lên.'));
    } finally {
      setUploading(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label="Tải tài liệu lên"
      onClose={() => setError(null)}
      onCancel={(e) => {
        if (uploading) e.preventDefault();
      }}
      className="m-0 mt-auto w-full max-w-none rounded-t-2xl bg-surface p-0 text-ink backdrop:bg-black/50 lg:m-auto lg:max-w-md lg:rounded-2xl"
    >
      <form ref={formRef} onSubmit={(e) => void submit(e)} className="flex flex-col gap-3 p-4">
        <p className="text-lg font-bold text-brand">Tải tài liệu lên</p>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Tệp (PDF, DOCX, PPTX, XLSX, PNG, JPG, tối đa 50 MB)</span>
          <input
            name="file"
            type="file"
            accept={ACCEPT}
            required
            className="min-h-11 rounded-lg border border-field p-2"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Tiêu đề</span>
          <input
            name="title"
            type="text"
            required
            maxLength={200}
            className="min-h-11 rounded-lg border border-field px-3"
          />
        </label>
        <fieldset className="flex flex-col gap-1">
          <legend className="font-semibold">Chia sẻ cho</legend>
          <label className="flex min-h-11 items-center gap-2">
            <input type="radio" name="visibility" value="SECTION" defaultChecked className="size-5" />
            Lớp
          </label>
          <label className="flex min-h-11 items-center gap-2">
            <input type="radio" name="visibility" value="COURSE" className="size-5" />
            Cả môn
          </label>
        </fieldset>
        {error && <ErrorNote>{error}</ErrorNote>}
        <button
          type="submit"
          disabled={uploading}
          className="min-h-11 rounded-lg bg-accent px-3 font-semibold text-on-accent disabled:opacity-60"
        >
          {uploading ? 'Đang tải lên...' : 'Tải lên'}
        </button>
        <button
          type="button"
          disabled={uploading}
          onClick={() => dialogRef.current?.close()}
          className="min-h-11 rounded-lg border border-brand px-3 font-semibold text-brand disabled:opacity-60"
        >
          Hủy
        </button>
      </form>
    </dialog>
  );
}
