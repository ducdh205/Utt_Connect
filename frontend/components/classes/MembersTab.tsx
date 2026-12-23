'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { compareVnName, toSearch } from '@utt/shared';
import { Button } from '@/components/ui/Button';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { useModalDialog } from '@/lib/dialog';

interface Member {
  id: string;
  name: string;
  studentCode: string | null;
  isLeader: boolean;
}

/** Tab Thành viên: tìm không dấu; giảng viên bấm một dòng để gán hoặc bỏ lớp trưởng. */
export function MembersTab({ sectionId, canManage }: { sectionId: string; canManage: boolean }) {
  const id = sectionId;
  const [members, setMembers] = useState<Member[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Member | null>(null);
  // Tách riêng với `selected` để nội dung còn nguyên trong lúc hộp trượt xuống.
  const [open, setOpen] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  const loadMembers = useCallback(
    () => apiFetch<{ items: Member[] }>(`/sections/${id}/members`).then((r) => setMembers(r.items)),
    [id],
  );

  useEffect(() => {
    loadMembers().catch((e: unknown) => setError(errorMessage(e, 'Không tải được danh sách thành viên.')));
  }, [loadMembers]);

  // Lớp trưởng lên đầu, còn lại theo thứ tự Việt Nam (tên trước, rồi họ đệm).
  const sorted = useMemo(
    () => [...(members ?? [])].sort((a, b) => Number(b.isLeader) - Number(a.isLeader) || compareVnName(a.name, b.name)),
    [members],
  );
  const visible = useMemo(() => {
    const q = toSearch(query);
    if (!q) return sorted;
    return sorted.filter((m) => toSearch(m.name).includes(q) || toSearch(m.studentCode ?? '').includes(q));
  }, [sorted, query]);

  const dialogRef = useModalDialog(open);

  const closeSheet = () => {
    if (!busy) dialogRef.current?.close();
  };

  async function toggle(m: Member) {
    setBusy(true);
    setSheetError(null);
    try {
      await apiFetch(`/sections/${id}/leader`, {
        method: 'PATCH',
        body: JSON.stringify({ userId: m.id, isLeader: !m.isLeader }),
      });
      await loadMembers();
      dialogRef.current?.close();
    } catch (e) {
      setSheetError(errorMessage(e, 'Không cập nhật được lớp trưởng.'));
    } finally {
      setBusy(false);
    }
  }

  const rowContent = (m: Member) => (
    <>
      <span className="min-w-0 flex-1 truncate font-semibold text-ink">{m.name}</span>
      {m.studentCode && <span className="shrink-0 text-sm text-muted">{m.studentCode}</span>}
      {m.isLeader && (
        <span className="shrink-0 rounded-lg bg-accent px-2 py-0.5 text-sm font-semibold text-on-accent">
          Lớp trưởng
        </span>
      )}
    </>
  );
  const rowClass = 'flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left';

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-bold text-brand">Thành viên</h2>
      {error && <ErrorNote>{error}</ErrorNote>}
      {members === null && !error && <p className="text-muted">Đang tải...</p>}
      {members && (
        <>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo tên hoặc mã SV"
            aria-label="Tìm thành viên"
            className="min-h-11 w-full rounded-lg border border-field bg-surface px-3 text-ink"
          />
          <p className="text-sm text-muted" data-testid="member-count">
            {query.trim() ? `${visible.length} / ${members.length} kết quả` : `${members.length} thành viên`}
          </p>
          <ul className="flex flex-col overflow-hidden rounded-lg border border-line bg-surface">
            {visible.map((m) => (
              <li key={m.id} data-testid="member-row" className="border-b border-line last:border-b-0">
                {canManage ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(m);
                      setOpen(true);
                    }}
                    className={rowClass}
                  >
                    {rowContent(m)}
                  </button>
                ) : (
                  <div className={rowClass}>{rowContent(m)}</div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <dialog
        ref={dialogRef}
        aria-label={selected?.name}
        onClose={() => {
          setOpen(false);
          setSheetError(null);
        }}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) closeSheet();
        }}
        className="modal"
      >
        {selected && (
          <div className="flex flex-col gap-3">
            <div>
              <p className="text-lg font-bold text-ink">{selected.name}</p>
              {selected.studentCode && <p className="text-sm text-muted">{selected.studentCode}</p>}
            </div>
            {sheetError && <ErrorNote>{sheetError}</ErrorNote>}
            <Button busy={busy} onClick={() => void toggle(selected)}>
              {selected.isLeader ? 'Bỏ lớp trưởng' : 'Gán lớp trưởng'}
            </Button>
            <Button variant="outline" disabled={busy} onClick={closeSheet}>
              Đóng
            </Button>
          </div>
        )}
      </dialog>
    </div>
  );
}
