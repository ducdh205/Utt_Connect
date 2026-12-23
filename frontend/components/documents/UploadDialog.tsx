'use client';

import { type RefObject, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { UploadStatus } from '@/components/ui/UploadStatus';
import { apiUpload, errorMessage } from '@/lib/api';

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
  const [percent, setPercent] = useState<number | null>(null);
  const uploading = percent !== null;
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
    setPercent(0);
    setError(null);
    try {
      await apiUpload('/documents', body, setPercent);
      dialogRef.current?.close();
      formRef.current?.reset();
      await onUploaded();
    } catch (err) {
      setError(errorMessage(err, 'Không tải được tệp lên.'));
    } finally {
      setPercent(null);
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
      className="modal"
    >
      <form ref={formRef} onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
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
        <UploadStatus percent={percent} />
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button type="submit" busy={uploading} busyLabel="Đang gửi…">
          Tải lên
        </Button>
        <Button variant="outline" disabled={uploading} onClick={() => dialogRef.current?.close()}>
          Hủy
        </Button>
      </form>
    </dialog>
  );
}
