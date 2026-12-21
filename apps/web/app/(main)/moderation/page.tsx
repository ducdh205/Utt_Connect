'use client';

import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import {
  RESTRICTION_FEATURES,
  RESTRICTION_LABELS,
  isStaff,
  type Page,
  type ReportContextDto,
  type ReportDto,
  type ReportTargetType,
  type RestrictionDto,
  type RestrictionFeature,
} from '@utt/shared';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { useMe } from '@/lib/chat';
import { formatRelative, formatTime } from '@/lib/time';

const TARGET_LABELS: Record<ReportTargetType, string> = {
  POST: 'Bài viết',
  COMMENT: 'Bình luận',
  MESSAGE: 'Tin nhắn',
  USER: 'Người dùng',
  LISTING: 'Tin rao bán',
  DOCUMENT: 'Tài liệu',
  STUDY_POST: 'Bài bạn học, gia sư',
  CLASSIFIED: 'Tin rao vặt',
  QUESTION: 'Câu hỏi môn học',
  ANSWER: 'Câu trả lời',
  COURSE_REVIEW: 'Kinh nghiệm môn học',
};
const DURATIONS = [
  { label: '1 giờ', hours: 1 },
  { label: '1 ngày', hours: 24 },
  { label: '3 ngày', hours: 72 },
  { label: '7 ngày', hours: 168 },
  { label: '30 ngày', hours: 720 },
];
/** Loại nội dung khôi phục được (tài liệu đã gỡ thì mất phần chỉ mục của trợ lý nên không bỏ ẩn). */
const UNHIDABLE = new Set<ReportTargetType>(['POST', 'COMMENT', 'MESSAGE', 'LISTING', 'STUDY_POST', 'CLASSIFIED', 'QUESTION', 'ANSWER', 'COURSE_REVIEW']);
const reportsKey = ['mod-reports'] as const;
const restrictionsKey = ['mod-restrictions'] as const;
const button = 'min-h-11 rounded-lg px-4 font-bold disabled:opacity-50';
const field = 'min-h-11 rounded-lg border border-line bg-surface px-3 text-base text-ink';

type Tab = 'open' | 'done' | 'restrictions';
const TABS: { id: Tab; label: string }[] = [
  { id: 'open', label: 'Đang chờ' },
  { id: 'done', label: 'Đã xử lý' },
  { id: 'restrictions', label: 'Đang hạn chế' },
];

export default function ModerationPage() {
  const { data: me, isPending } = useMe();
  const allowed = isStaff(me?.role);
  const [tab, setTab] = useState<Tab>('open');
  const open = useQuery({
    queryKey: [...reportsKey, 'OPEN'],
    enabled: allowed,
    queryFn: () => apiFetch<Page<ReportDto>>('/moderation/reports?status=OPEN&limit=50'),
  });

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Kiểm duyệt</h1>
      {isPending && <p className="text-muted">Đang tải...</p>}
      {me && !allowed && <p role="alert">Chỉ điều hành viên hoặc quản trị viên mới được vào trang này.</p>}
      {allowed && (
        <>
          <div role="tablist" aria-label="Mục kiểm duyệt" className="flex gap-2">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`min-h-11 flex-1 rounded-lg border px-2 font-semibold ${tab === t.id ? 'border-brand bg-brand text-on-brand' : 'border-line bg-surface text-brand'}`}
              >
                {t.label}
                {t.id === 'open' && open.data ? ` (${new Set(open.data.items.map((r) => `${r.targetType}:${r.targetId}`)).size})` : ''}
              </button>
            ))}
          </div>
          {tab === 'open' && <OpenQueue q={open} />}
          {tab === 'done' && <History />}
          {tab === 'restrictions' && <Restrictions />}
        </>
      )}
    </section>
  );
}

function OpenQueue({ q }: { q: UseQueryResult<Page<ReportDto>> }) {
  if (q.isPending) return <p className="text-muted">Đang tải...</p>;
  if (q.isError) return <ErrorNote>{errorMessage(q.error, 'Không tải được hàng đợi báo cáo.')}</ErrorNote>;
  if (q.data.items.length === 0) return <p data-testid="queue-empty" className="text-muted">Không có báo cáo nào đang chờ.</p>;
  // Gộp các báo cáo về cùng một nội dung: xử lý một lần là đóng hết.
  const groups = new Map<string, ReportDto[]>();
  for (const r of q.data.items) {
    const k = `${r.targetType}:${r.targetId}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return (
    <ul className="flex flex-col gap-3">
      {[...groups.values()].map((rs) => (
        <ReportItem key={rs[0].id} report={rs[0]} others={rs.slice(1)} />
      ))}
    </ul>
  );
}

function TargetPreview({ report }: { report: ReportDto }) {
  return (
    <blockquote className="rounded-lg border-l-4 border-accent bg-canvas p-3 break-words whitespace-pre-wrap text-ink">
      {report.target.hidden && <span className="mb-1 inline-block rounded-full bg-brand px-2 text-sm font-semibold text-on-brand">Đang ẩn</span>}
      <span data-testid="report-summary" className="block">
        {report.target.summary}
      </span>
      {report.target.authorName && <span className="mt-1 block text-sm text-muted">Tác giả: {report.target.authorName}</span>}
    </blockquote>
  );
}

function ReportItem({ report, others }: { report: ReportDto; others: ReportDto[] }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [context, setContext] = useState<ReportContextDto | null>(null);
  const [restricting, setRestricting] = useState(false);
  const [feature, setFeature] = useState<RestrictionFeature>('POST');
  const [hours, setHours] = useState(24);
  const [alsoHide, setAlsoHide] = useState(true);
  const [note, setNote] = useState('');
  const canHide = report.targetType !== 'USER';

  async function act(path: string, body: object) {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/moderation/reports/${report.id}/${path}`, { method: 'POST', body: JSON.stringify({ ...body, note: note.trim() || undefined }) });
      // Bỏ qua chỉ đóng một báo cáo: đóng nốt các báo cáo trùng để không phải bấm từng thẻ.
      if (path === 'dismiss') {
        for (const o of others) await apiFetch(`/moderation/reports/${o.id}/dismiss`, { method: 'POST', body: JSON.stringify({ note: note.trim() || undefined }) });
      }
      await qc.invalidateQueries({ queryKey: reportsKey });
      await qc.invalidateQueries({ queryKey: restrictionsKey });
    } catch (e) {
      setError(errorMessage(e, 'Không xử lý được báo cáo.'));
      setBusy(false);
    }
  }

  async function loadContext() {
    setError(null);
    try {
      setContext(await apiFetch<ReportContextDto>(`/moderation/reports/${report.id}/context`));
    } catch (e) {
      setError(errorMessage(e, 'Không tải được ngữ cảnh.'));
    }
  }

  const reporters = [report, ...others];
  return (
    <li data-testid="report" className="flex flex-col gap-2 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-4">
      <p className="flex flex-wrap items-center gap-x-2">
        <span className="rounded-full border border-info px-2 text-sm text-ink">{TARGET_LABELS[report.targetType]}</span>
        {others.length > 0 && <span className="rounded-full bg-accent px-2 text-sm font-bold text-on-accent">{reporters.length} lượt báo cáo</span>}
        <span className="text-sm text-muted">
          {report.reporter.name} báo cáo, {formatRelative(report.createdAt)}
        </span>
      </p>
      <div>
        <span className="font-bold">Lý do: </span>
        {reporters.length === 1 ? (
          <span className="break-words whitespace-pre-wrap">{report.reason}</span>
        ) : (
          <ul className="list-disc pl-5">
            {reporters.map((r) => (
              <li key={r.id} className="break-words whitespace-pre-wrap">
                {r.reason} <span className="text-sm text-muted">({r.reporter.name})</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <TargetPreview report={report} />
      {report.targetType === 'MESSAGE' &&
        (context ? (
          <ol data-testid="report-context" className="flex flex-col gap-1 rounded-lg border border-line p-2">
            {[...context.before, context.message].map((m) => (
              <li key={m.id} className={m.id === context.message.id ? 'border-l-4 border-accent bg-canvas pl-2 font-bold' : 'pl-3'}>
                <span className="text-sm text-muted">
                  {m.sender.name}, {formatTime(m.createdAt)}
                </span>
                <span className="block break-words whitespace-pre-wrap">{m.body}</span>
                {/* Điều hành viên không phải thành viên nên không tải được tệp: chỉ hiện tên, không có liên kết. */}
                {m.attachments.map((a) => (
                  <span key={a.id} className="block text-sm text-muted">[Tệp đính kèm: {a.name}]</span>
                ))}
              </li>
            ))}
          </ol>
        ) : (
          <button type="button" onClick={() => void loadContext()} className="min-h-11 self-start text-lg font-bold text-info underline">
            Xem ngữ cảnh
          </button>
        ))}
      <label className="flex flex-col gap-1">
        <span className="text-sm text-muted">Ghi chú xử lý (không bắt buộc, lưu vào lịch sử)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className={field} placeholder="Ví dụ: lừa đảo, đã nhắc nhở lần 1" />
      </label>
      {error && <ErrorNote>{error}</ErrorNote>}
      {restricting && (
        <form
          className="flex flex-col gap-2 rounded-lg border border-line p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void act('restrict', { feature, durationHours: hours, hide: canHide && alsoHide });
          }}
        >
          <label className="flex flex-col gap-1">
            <span>Hạn chế</span>
            <select value={feature} onChange={(e) => setFeature(e.target.value as RestrictionFeature)} className={field}>
              {RESTRICTION_FEATURES.map((f) => (
                <option key={f} value={f}>
                  {RESTRICTION_LABELS[f]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span>Trong</span>
            <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className={field}>
              {DURATIONS.map((d) => (
                <option key={d.hours} value={d.hours}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          {canHide && (
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" checked={alsoHide} onChange={(e) => setAlsoHide(e.target.checked)} className="size-5" />
              <span>Đồng thời ẩn nội dung này</span>
            </label>
          )}
          <button type="submit" disabled={busy} className={`${button} bg-accent text-on-accent`}>
            Áp dụng hạn chế
          </button>
        </form>
      )}
      <div className="flex flex-wrap gap-2">
        {canHide && (
          <button type="button" disabled={busy} onClick={() => void act('hide', {})} className={`${button} bg-accent text-on-accent`}>
            Ẩn
          </button>
        )}
        <button type="button" disabled={busy} aria-expanded={restricting} onClick={() => setRestricting((v) => !v)} className={`${button} border border-brand bg-surface text-brand`}>
          Hạn chế
        </button>
        <button type="button" disabled={busy} onClick={() => void act('dismiss', {})} className={`${button} border border-line bg-surface text-ink`}>
          Bỏ qua
        </button>
      </div>
    </li>
  );
}

const STATUS_LABEL: Record<string, string> = { RESOLVED: 'Đã xử lý', DISMISSED: 'Đã bỏ qua' };

function History() {
  const qc = useQueryClient();
  const [unhiding, setUnhiding] = useState<ReportDto | null>(null);
  const q = useQuery({
    queryKey: [...reportsKey, 'DONE'],
    queryFn: async () => {
      const [resolved, dismissed] = await Promise.all([
        apiFetch<Page<ReportDto>>('/moderation/reports?status=RESOLVED&limit=50'),
        apiFetch<Page<ReportDto>>('/moderation/reports?status=DISMISSED&limit=50'),
      ]);
      return [...resolved.items, ...dismissed.items].sort((a, b) => (b.resolvedAt ?? '').localeCompare(a.resolvedAt ?? ''));
    },
  });
  if (q.isPending) return <p className="text-muted">Đang tải...</p>;
  if (q.isError) return <ErrorNote>{errorMessage(q.error, 'Không tải được lịch sử xử lý.')}</ErrorNote>;
  if (q.data.length === 0) return <p className="text-muted">Chưa xử lý báo cáo nào.</p>;
  return (
    <>
      <ul className="flex flex-col gap-3">
        {q.data.map((r) => (
          <li key={r.id} data-testid="report-done" className="flex flex-col gap-2 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-4">
            <p className="flex flex-wrap items-center gap-x-2">
              <span className="rounded-full border border-info px-2 text-sm text-ink">{TARGET_LABELS[r.targetType]}</span>
              <span className="text-sm font-semibold text-brand">{STATUS_LABEL[r.status] ?? r.status}</span>
              {r.resolvedAt && <span className="text-sm text-muted">{formatRelative(r.resolvedAt)}</span>}
            </p>
            <p className="text-sm text-muted">
              {r.reporter.name} báo cáo: {r.reason}
            </p>
            <TargetPreview report={r} />
            {r.note && <p className="text-sm">Ghi chú: {r.note}</p>}
            {r.status === 'RESOLVED' && r.target.hidden && UNHIDABLE.has(r.targetType) && (
              <button type="button" onClick={() => setUnhiding(r)} className={`${button} self-start border border-brand bg-surface text-brand`}>
                Bỏ ẩn
              </button>
            )}
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={unhiding !== null}
        title="Bỏ ẩn nội dung?"
        confirmLabel="Bỏ ẩn"
        errorFallback="Không bỏ ẩn được nội dung."
        onClose={() => setUnhiding(null)}
        onConfirm={async () => {
          if (!unhiding) return;
          await apiFetch(`/moderation/reports/${unhiding.id}/unhide`, { method: 'POST', body: JSON.stringify({ note: 'Bỏ ẩn: ẩn nhầm' }) });
          await qc.invalidateQueries({ queryKey: reportsKey });
        }}
      >
        <p>Nội dung sẽ hiện lại với mọi người và báo cáo chuyển sang &quot;Đã bỏ qua&quot;. Hạn chế đã áp cho tác giả (nếu có) không tự gỡ.</p>
      </ConfirmDialog>
    </>
  );
}

function Restrictions() {
  const qc = useQueryClient();
  const [lifting, setLifting] = useState<RestrictionDto | null>(null);
  const q = useQuery({ queryKey: restrictionsKey, queryFn: () => apiFetch<{ items: RestrictionDto[] }>('/moderation/restrictions') });
  if (q.isPending) return <p className="text-muted">Đang tải...</p>;
  if (q.isError) return <ErrorNote>{errorMessage(q.error, 'Không tải được danh sách hạn chế.')}</ErrorNote>;
  if (q.data.items.length === 0) return <p className="text-muted">Không có ai đang bị hạn chế.</p>;
  return (
    <>
      <ul className="flex flex-col gap-2">
        {q.data.items.map((r) => (
          <li key={r.id} data-testid="restriction" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface p-3 shadow-[0_1px_2px_rgb(0_0_0/0.12)]">
            <span>
              <span className="font-bold">{r.userName}</span>: không được {RESTRICTION_LABELS[r.feature]} đến {formatDateTime(r.until)}
            </span>
            <button type="button" onClick={() => setLifting(r)} className={`${button} border border-brand bg-surface text-brand`}>
              Gỡ hạn chế
            </button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={lifting !== null}
        title="Gỡ hạn chế?"
        confirmLabel="Gỡ hạn chế"
        errorFallback="Không gỡ được hạn chế."
        onClose={() => setLifting(null)}
        onConfirm={async () => {
          if (!lifting) return;
          await apiFetch(`/moderation/restrictions/${lifting.id}`, { method: 'DELETE' });
          await qc.invalidateQueries({ queryKey: restrictionsKey });
        }}
      >
        <p>
          {lifting?.userName} sẽ {lifting ? RESTRICTION_LABELS[lifting.feature] : ''} lại được ngay và nhận thông báo.
        </p>
      </ConfirmDialog>
    </>
  );
}

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}
