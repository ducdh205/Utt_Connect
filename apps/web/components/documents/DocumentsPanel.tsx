'use client';

import { Download, FileText, Star, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DocumentDto } from '@utt/shared';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { useMe } from '@/lib/chat';
import { formatDate } from '@/lib/time';

const TYPE_LABEL: Record<string, string> = {
  'application/pdf': 'PDF',
  'image/png': 'PNG',
  'image/jpeg': 'JPG',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'DOCX',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PPTX',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'XLSX',
};
const ACCEPT = '.pdf,.docx,.pptx,.xlsx,.png,.jpg,.jpeg';

function Stars({ doc, onRate, busy }: { doc: DocumentDto; onRate: (stars: number) => void; busy: boolean }) {
  return (
    <div className="flex items-center gap-1" data-testid="doc-rating">
      <div role="group" aria-label="Đánh giá tài liệu" className="flex">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            disabled={busy}
            aria-label={`Đánh giá ${n} sao`}
            aria-pressed={doc.myStars === n}
            onClick={() => onRate(n)}
            className="flex size-11 items-center justify-center disabled:opacity-60"
          >
            <Star size={22} aria-hidden className={`text-accent ${(doc.myStars ?? 0) >= n ? 'fill-accent' : ''}`} />
          </button>
        ))}
      </div>
      <span className="text-sm text-muted" data-testid="doc-avg">
        {doc.avgStars === null ? 'Chưa có đánh giá' : `${doc.avgStars} sao (${doc.ratingCount})`}
      </span>
    </div>
  );
}

/**
 * Danh sách tài liệu của môn (hoặc của một lớp cộng tài liệu cả môn). Có `canUpload` thì hiện nút Tải lên
 * mở sheet chọn tệp, nhập tiêu đề, chọn phạm vi Lớp / Cả môn.
 */
export function DocumentsPanel({
  courseId,
  sectionId,
  canUpload = false,
}: {
  courseId: string;
  sectionId?: string;
  canUpload?: boolean;
}) {
  const [docs, setDocs] = useState<DocumentDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState<DocumentDto | null>(null);
  const me = useMe().data;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const load = useCallback(
    () =>
      apiFetch<{ items: DocumentDto[] }>(`/courses/${courseId}/documents${sectionId ? `?sectionId=${sectionId}` : ''}`)
        .then((r) => setDocs(r.items))
        .catch((e: unknown) => setError(errorMessage(e, 'Không tải được danh sách tài liệu.'))),
    [courseId, sectionId],
  );
  useEffect(() => {
    void load();
  }, [load]);

  async function rate(doc: DocumentDto, stars: number) {
    setBusyId(doc.id);
    setError(null);
    try {
      await apiFetch(`/documents/${doc.id}/rating`, { method: 'PUT', body: JSON.stringify({ stars }) });
      await load();
    } catch (e) {
      setError(errorMessage(e, 'Không gửi được đánh giá.'));
    } finally {
      setBusyId(null);
    }
  }

  /** Gọi từ hộp xác nhận: lỗi được ném lại để hộp hiện ngay tại chỗ. */
  async function remove(doc: DocumentDto) {
    setBusyId(doc.id);
    setError(null);
    try {
      await apiFetch(`/documents/${doc.id}`, { method: 'DELETE' });
      await load();
    } finally {
      setBusyId(null);
    }
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const file = data.get('file');
    if (!(file instanceof File) || file.size === 0) {
      setSheetError('Hãy chọn tệp để tải lên.');
      return;
    }
    const body = new FormData();
    body.set('file', file);
    body.set('title', String(data.get('title') ?? ''));
    body.set('visibility', String(data.get('visibility') ?? 'SECTION'));
    body.set('courseId', courseId);
    if (sectionId) body.set('sectionId', sectionId);
    setUploading(true);
    setSheetError(null);
    try {
      await apiFetch('/documents', { method: 'POST', body });
      dialogRef.current?.close();
      formRef.current?.reset();
      await load();
    } catch (err) {
      setSheetError(errorMessage(err, 'Không tải được tệp lên.'));
    } finally {
      setUploading(false);
    }
  }

  async function setVisibility(doc: DocumentDto, visibility: 'SECTION' | 'COURSE') {
    if (doc.visibility === visibility) return;
    setBusyId(doc.id);
    setError(null);
    try {
      await apiFetch(`/documents/${doc.id}`, { method: 'PATCH', body: JSON.stringify({ visibility }) });
      await load();
    } catch (e) {
      setError(errorMessage(e, 'Không đổi được phạm vi chia sẻ.'));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-brand">Tài liệu</h2>
        {canUpload && (
          <button
            type="button"
            data-testid="open-upload"
            onClick={() => {
              setSheetError(null);
              dialogRef.current?.showModal();
            }}
            className="flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 font-bold text-on-accent"
          >
            <Upload size={20} aria-hidden />
            Tải lên
          </button>
        )}
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {docs && docs.length === 0 && <p className="text-muted">Chưa có tài liệu nào.</p>}
      {!docs && !error && <p className="text-muted">Đang tải...</p>}
      <ul className="flex flex-col gap-3">
        {docs?.map((d) => (
          <li key={d.id} data-testid="document-item" className="flex flex-col gap-2 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-3">
            <div className="flex items-start gap-3">
              <FileText size={24} aria-hidden className="mt-1 shrink-0 text-brand" />
              <div className="min-w-0 flex-1">
                <p className="break-words font-semibold text-ink">{d.title}</p>
                <p className="text-sm text-muted">
                  {TYPE_LABEL[d.mime] ?? 'Tệp'} · {d.uploader.name} · {formatDate(d.createdAt)} · {d.visibility === 'COURSE' ? 'Cả môn' : 'Chỉ lớp'}
                </p>
              </div>
            </div>
            {d.canChangeVisibility && (
              <div role="group" aria-label="Phạm vi chia sẻ" data-testid="visibility-toggle" className="flex overflow-hidden rounded-lg border border-brand">
                {(['SECTION', 'COURSE'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    disabled={busyId === d.id}
                    aria-pressed={d.visibility === v}
                    onClick={() => void setVisibility(d, v)}
                    className={`min-h-11 flex-1 px-3 font-semibold disabled:opacity-60 ${d.visibility === v ? 'bg-brand text-on-brand' : 'bg-surface text-brand'}`}
                  >
                    {v === 'SECTION' ? 'Lớp' : 'Cả môn'}
                  </button>
                ))}
              </div>
            )}
            <Stars doc={d} busy={busyId === d.id} onRate={(n) => void rate(d, n)} />
            <div className="flex gap-2">
              <a
                href={`/api/documents/${d.id}/content`}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-brand px-3 font-semibold text-brand"
              >
                <Download size={20} aria-hidden />
                Mở
              </a>
              {d.canRemove && (
                <button
                  type="button"
                  disabled={busyId === d.id}
                  onClick={() => setRemoving(d)}
                  aria-label={`Gỡ tài liệu ${d.title}`}
                  className="flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 font-semibold text-ink disabled:opacity-60"
                >
                  <Trash2 size={20} aria-hidden />
                  Gỡ
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {canUpload && (
        <dialog
          ref={dialogRef}
          aria-label="Tải tài liệu lên"
          onCancel={(e) => {
            if (uploading) e.preventDefault();
          }}
          className="m-0 mt-auto w-full max-w-none rounded-t-2xl bg-surface p-0 text-ink backdrop:bg-black/50 lg:m-auto lg:max-w-md lg:rounded-2xl"
        >
          <form ref={formRef} onSubmit={(e) => void submit(e)} className="flex flex-col gap-3 p-4">
            <p className="text-lg font-bold text-brand">Tải tài liệu lên</p>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Tệp (PDF, DOCX, PPTX, XLSX, PNG, JPG, tối đa 50 MB)</span>
              <input name="file" type="file" accept={ACCEPT} required className="min-h-11 rounded-lg border border-line p-2" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Tiêu đề</span>
              <input name="title" type="text" required maxLength={200} className="min-h-11 rounded-lg border border-line px-3" />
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
            {sheetError && <ErrorNote>{sheetError}</ErrorNote>}
            <button type="submit" disabled={uploading} className="min-h-11 rounded-lg bg-accent px-3 font-semibold text-on-accent disabled:opacity-60">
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
      )}
      <ConfirmDialog
        open={removing !== null}
        title="Gỡ tài liệu?"
        confirmLabel="Gỡ tài liệu"
        errorFallback="Không gỡ được tài liệu."
        onClose={() => setRemoving(null)}
        onConfirm={() => (removing ? remove(removing) : Promise.resolve())}
      >
        <p>
          <strong>{removing?.title}</strong> sẽ biến mất khỏi danh sách và trợ lý AI không dùng tài liệu này nữa. Không hoàn tác được.
        </p>
        {removing && me && removing.uploader.id !== me.id && <p className="text-muted">Tài liệu này do {removing.uploader.name} tải lên.</p>}
      </ConfirmDialog>
    </div>
  );
}
