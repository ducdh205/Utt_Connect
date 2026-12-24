'use client';

import { type RefObject, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { UploadStatus } from '@/components/ui/UploadStatus';
import { errorMessage } from '@/lib/api';
import { useUpload } from '@/lib/upload';

const ACCEPT = '.pdf,.docx,.pptx,.xlsx,.png,.jpg,.jpeg';

/** Hộp tải tài liệu lên. Nơi dùng mở bằng `dialogRef.current.showModal()`. */
export function UploadDialog({
  dialogRef,
  courseId,
  sectionId,
  onSettled,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  courseId: string;
  sectionId?: string;
  /** Lượt tải kết thúc, kể cả khi hỏng hay bị ngừng: tệp có thể đã được lưu nên phải tải lại danh sách. */
  onSettled: () => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const { percent, send, cancel } = useUpload();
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
    setError(null);
    try {
      if (await send('/documents', body)) {
        dialogRef.current?.close();
        formRef.current?.reset();
      } else if (dialogRef.current?.open) {
        setError('Đã ngừng tải. Nếu tệp đã gửi xong thì tài liệu vẫn được lưu, hãy xem lại danh sách trước khi tải lại.');
      }
    } catch (err) {
      setError(errorMessage(err, 'Không tải được tệp lên.'));
    }
    await onSettled();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label="Tải tài liệu lên"
      onClose={() => {
        cancel();
        setError(null);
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
            className="min-h-11 w-full min-w-0 rounded-lg border border-field p-2"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Tiêu đề</span>
          <input
            name="title"
            type="text"
            required
            maxLength={200}
            className="min-h-11 w-full min-w-0 rounded-lg border border-field px-3"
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
        <UploadStatus percent={percent} onCancel={cancel} />
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button type="submit" disabled={percent !== null}>
          Tải lên
        </Button>
        <Button variant="outline" onClick={() => dialogRef.current?.close()}>
          Hủy
        </Button>
      </form>
    </dialog>
  );
}
