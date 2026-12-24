'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { LoadError } from '@/components/ui/LoadError';
import { Tabs } from '@/components/ui/Tabs';
import { UploadStatus } from '@/components/ui/UploadStatus';
import { ApiError, apiFetch, errorMessage } from '@/lib/api';
import { useUpload } from '@/lib/upload';

interface RosterRow {
  row: number;
  studentCode: string;
  name: string;
  email: string;
  courseCode: string;
  sectionCode: string;
}
interface Preview {
  importId: string;
  added: RosterRow[];
  removed: { userId: string; sectionId: string }[];
  removedDetails: {
    userId: string;
    sectionId: string;
    name: string;
    studentCode: string | null;
    courseCode: string;
    sectionCode: string;
  }[];
  errors: { row: number; message: string }[];
  sections: { courseCode: string; courseName: string; code: string; studentCount: number; isNew: boolean }[];
}

type Tab = 'added' | 'removed' | 'errors';
const TAB_LABEL: Record<Tab, string> = { added: 'Thêm', removed: 'Rút', errors: 'Lỗi' };
const MAX_ROWS_SHOWN = 200;

const cellClass = 'border-b border-line px-2 py-2 text-left align-top';

export function RosterImport({ onApplied }: { onApplied?: () => void }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [tab, setTab] = useState<Tab>('added');
  const [applying, setApplying] = useState(false);
  const { percent, send, cancel } = useUpload();
  const busy = applying || percent !== null;
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  /** Tệp chưa gửi được vì mạng hoặc máy chủ, để thử lại mà không phải chọn lại. */
  const [unsent, setUnsent] = useState<File | null>(null);
  const [confirming, setConfirming] = useState(false);

  async function upload(file: File | undefined) {
    if (!file) return;
    setMessage(null);
    setUnsent(null);
    setPreview(null);
    try {
      const body = new FormData();
      body.append('file', file);
      const result = await send<Preview>('/rosters/preview', body);
      // Mới xem trước, chưa đổi lớp nào: ngừng tải thì không có gì phải làm mới.
      if (!result) return;
      if (!result.sections.length && !result.errors.length) {
        setMessage({ ok: false, text: 'Tệp chưa có sinh viên nào.' });
        return;
      }
      setPreview({ ...result, added: [...result.added].sort((a, b) => a.row - b.row) });
      // Rút sinh viên là thao tác dễ nhầm nhất: mở sẵn tab Rút để giảng viên thấy ngay ai sẽ bị rút.
      setTab(
        result.removed.length ? 'removed' : result.added.length ? 'added' : result.errors.length ? 'errors' : 'added',
      );
    } catch (e) {
      // Máy chủ chê tệp thì gửi lại cũng vô ích.
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) setMessage({ ok: false, text: e.message });
      else setUnsent(file);
    }
  }

  /** Ném lỗi lên hộp xác nhận khi được gọi từ đó; gọi trực tiếp thì hiện lỗi dưới nút. */
  async function doApply() {
    if (!preview) return;
    setApplying(true);
    setMessage(null);
    try {
      await apiFetch(`/rosters/${preview.importId}/apply`, { method: 'POST' });
      setMessage({ ok: true, text: `Đã áp dụng danh sách cho ${preview.sections.length} lớp.` });
      setPreview(null);
      onApplied?.();
    } finally {
      setApplying(false);
    }
  }

  function apply() {
    if (!preview) return;
    if (preview.removed.length > 0) {
      setConfirming(true);
      return;
    }
    doApply().catch((e: unknown) => setMessage({ ok: false, text: errorMessage(e, 'Không áp dụng được danh sách.') }));
  }

  const counts: Record<Tab, number> = {
    added: preview?.added.length ?? 0,
    removed: preview?.removed.length ?? 0,
    errors: preview?.errors.length ?? 0,
  };

  return (
    <Card as="section" className="flex flex-col gap-3 p-4" aria-labelledby="roster-title">
      <h2 id="roster-title" className="text-lg font-bold text-brand">
        Nhập danh sách
      </h2>
      <p className="text-muted">
        Tải lên tệp Excel (.xlsx, không nhận .csv) gồm các cột Mã SV, Họ tên, Email, Mã môn, Tên môn, Mã lớp, Email GV.
        Tệp phải có đủ sinh viên của cả lớp: ai đang trong lớp mà không có tên trong tệp sẽ bị rút. Hãy xem trước rồi
        mới áp dụng.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex min-h-11 cursor-pointer items-center rounded-lg border border-brand px-4 font-bold text-brand has-focus-visible:outline-2 has-focus-visible:outline-offset-2">
          Chọn tệp Excel
          <input
            type="file"
            accept=".xlsx"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              void upload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        <a
          href="/mau-danh-sach.xlsx"
          download
          className="flex min-h-11 items-center font-semibold text-brand underline"
        >
          Tải tệp mẫu
        </a>
      </div>

      <UploadStatus percent={percent} onCancel={cancel} />
      {unsent && <LoadError compact message="Không tải được tệp lên." onRetry={() => void upload(unsent)} />}
      {message &&
        (message.ok ? (
          <p role="status" className="text-brand">
            {message.text}
          </p>
        ) : (
          <ErrorNote>{message.text}</ErrorNote>
        ))}

      {preview && (
        <div className="flex flex-col gap-3">
          <p data-testid="roster-summary" className="font-semibold text-ink">
            Tệp có {preview.sections.length} lớp
          </p>
          <ul className="text-sm text-muted">
            {preview.sections.map((s) => (
              <li key={`${s.courseCode}-${s.code}`}>
                {s.courseCode} - {s.courseName}, lớp {s.code}: {s.studentCount} sinh viên{s.isNew ? ' (lớp mới)' : ''}
              </li>
            ))}
          </ul>

          {counts.removed > 0 && (
            <ErrorNote>
              Áp dụng sẽ <strong>rút {counts.removed} sinh viên</strong> khỏi lớp vì không có tên trong tệp. Nếu bạn chỉ
              muốn thêm sinh viên, hãy dùng tệp có đủ danh sách cả lớp.
            </ErrorNote>
          )}

          <Tabs
            label="Kết quả xem trước"
            idPrefix="roster"
            panelId="roster-panel"
            value={tab}
            onChange={setTab}
            items={(Object.keys(TAB_LABEL) as Tab[]).map((t) => ({ value: t, label: `${TAB_LABEL[t]} (${counts[t]})` }))}
          />

          <div role="tabpanel" id="roster-panel" aria-labelledby={`roster-${tab}`} className="overflow-x-auto">
            {counts[tab] === 0 ? (
              <p className="text-muted">Không có dòng nào.</p>
            ) : (
              <table className="w-full min-w-[480px] text-sm">
                <thead>
                  {tab === 'errors' ? (
                    <tr>
                      <th className={cellClass}>Dòng</th>
                      <th className={cellClass}>Lỗi</th>
                    </tr>
                  ) : (
                    <tr>
                      {tab === 'added' && <th className={cellClass}>Dòng</th>}
                      <th className={cellClass}>Mã SV</th>
                      <th className={cellClass}>Họ tên</th>
                      <th className={cellClass}>Lớp</th>
                    </tr>
                  )}
                </thead>
                <tbody>
                  {tab === 'added' &&
                    preview.added.slice(0, MAX_ROWS_SHOWN).map((r) => (
                      <tr key={`${r.row}`}>
                        <td className={cellClass}>{r.row}</td>
                        <td className={cellClass}>{r.studentCode}</td>
                        <td className={cellClass}>{r.name}</td>
                        <td className={cellClass}>
                          {r.courseCode} - {r.sectionCode}
                        </td>
                      </tr>
                    ))}
                  {tab === 'removed' &&
                    preview.removedDetails.slice(0, MAX_ROWS_SHOWN).map((r) => (
                      <tr key={`${r.userId}-${r.sectionId}`}>
                        <td className={cellClass}>{r.studentCode ?? ''}</td>
                        <td className={cellClass}>{r.name}</td>
                        <td className={cellClass}>
                          {r.courseCode} - {r.sectionCode}
                        </td>
                      </tr>
                    ))}
                  {tab === 'errors' &&
                    preview.errors.slice(0, MAX_ROWS_SHOWN).map((r) => (
                      <tr key={r.row}>
                        <td className={cellClass}>{r.row}</td>
                        <td className={cellClass}>{r.message}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
            {counts[tab] > MAX_ROWS_SHOWN && (
              <p className="pt-2 text-sm text-muted">Chỉ hiện {MAX_ROWS_SHOWN} dòng đầu, còn lại vẫn được xử lý.</p>
            )}
          </div>

          {/* Không thêm, không rút ai thì vẫn áp dụng được: máy chủ còn điền mã SV cho tài khoản chưa có mã. */}
          {counts.added + counts.removed === 0 && (
            <p className="font-semibold text-ink">Không có sinh viên nào được thêm hay rút.</p>
          )}
          <Button busy={applying} disabled={busy} onClick={apply} className="lg:self-start">
            {counts.removed > 0 ? `Áp dụng (rút ${counts.removed} sinh viên)` : 'Áp dụng'}
          </Button>
        </div>
      )}
      <ConfirmDialog
        open={confirming}
        title={`Rút ${counts.removed} sinh viên?`}
        confirmLabel="Rút và áp dụng"
        errorFallback="Không áp dụng được danh sách."
        onClose={() => setConfirming(false)}
        onConfirm={doApply}
      >
        <p>
          {counts.removed} sinh viên đang học sẽ bị rút khỏi lớp vì không có tên trong tệp
          {counts.added > 0 ? `, đồng thời thêm ${counts.added} sinh viên mới` : ''}.
        </p>
        <ul className="max-h-40 list-disc overflow-y-auto pl-5 text-sm text-muted">
          {preview?.removedDetails.slice(0, 20).map((r) => (
            <li key={`${r.userId}-${r.sectionId}`}>
              {r.name} ({r.courseCode} - {r.sectionCode})
            </li>
          ))}
          {counts.removed > 20 && <li>và {counts.removed - 20} người khác</li>}
        </ul>
      </ConfirmDialog>
    </Card>
  );
}
