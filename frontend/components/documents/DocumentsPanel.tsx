'use client';

import { Upload } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DocumentDto } from '@utt/shared';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { useMe } from '@/lib/chat';
import { DocumentItem } from './DocumentItem';
import { UploadDialog } from './UploadDialog';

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
  const [removing, setRemoving] = useState<DocumentDto | null>(null);
  const me = useMe().data;
  const dialogRef = useRef<HTMLDialogElement>(null);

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
            onClick={() => dialogRef.current?.showModal()}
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
          <DocumentItem
            key={d.id}
            doc={d}
            busy={busyId === d.id}
            onRate={(stars) => void rate(d, stars)}
            onSetVisibility={(visibility) => void setVisibility(d, visibility)}
            onRemove={() => setRemoving(d)}
          />
        ))}
      </ul>

      {canUpload && <UploadDialog dialogRef={dialogRef} courseId={courseId} sectionId={sectionId} onUploaded={load} />}
      <ConfirmDialog
        open={removing !== null}
        title="Gỡ tài liệu?"
        confirmLabel="Gỡ tài liệu"
        errorFallback="Không gỡ được tài liệu."
        onClose={() => setRemoving(null)}
        onConfirm={() => (removing ? remove(removing) : Promise.resolve())}
      >
        <p>
          <strong>{removing?.title}</strong> sẽ biến mất khỏi danh sách và trợ lý AI không dùng tài liệu này nữa. Không
          hoàn tác được.
        </p>
        {removing && me && removing.uploader.id !== me.id && (
          <p className="text-muted">Tài liệu này do {removing.uploader.name} tải lên.</p>
        )}
      </ConfirmDialog>
    </div>
  );
}
