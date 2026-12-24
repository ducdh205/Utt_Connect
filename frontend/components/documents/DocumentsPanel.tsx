'use client';

import { Upload } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { DocumentDto } from '@utt/shared';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { LoadState } from '@/components/ui/LoadState';
import { RowSkeleton } from '@/components/ui/Skeleton';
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
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['documents', courseId, sectionId],
    queryFn: () =>
      apiFetch<{ items: DocumentDto[] }>(
        `/courses/${courseId}/documents${sectionId ? `?sectionId=${sectionId}` : ''}`,
      ).then((r) => r.items),
  });
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<DocumentDto | null>(null);
  const me = useMe().data;
  const dialogRef = useRef<HTMLDialogElement>(null);

  /** Cùng một tài liệu có ở trang lớp và trang môn. */
  const load = () => qc.invalidateQueries({ queryKey: ['documents', courseId] });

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-brand">Tài liệu</h2>
        {canUpload && (
          <Button data-testid="open-upload" onClick={() => dialogRef.current?.showModal()}>
            <Upload size={20} aria-hidden />
            Tải lên
          </Button>
        )}
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      <LoadState q={q} label="Đang tải tài liệu…" message="Không tải được danh sách tài liệu.">
        <RowSkeleton rows={3} />
      </LoadState>
      {q.data?.length === 0 && (
        <EmptyState
          title="Chưa có tài liệu nào."
          hint={canUpload ? 'Bấm Tải lên để chia sẻ tài liệu đầu tiên.' : 'Thành viên lớp tải tài liệu lên ở trang lớp.'}
        />
      )}
      <ul className="flex flex-col gap-3">
        {q.data?.map((d) => (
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

      {canUpload && <UploadDialog dialogRef={dialogRef} courseId={courseId} sectionId={sectionId} onSettled={load} />}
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
