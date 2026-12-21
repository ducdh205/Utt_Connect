'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RESTRICTION_FEATURES, RESTRICTION_LABELS, type Page, type ReportContextDto, type ReportDto, type ReportTargetType, type RestrictionFeature } from '@utt/shared';
import { useState } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { ApiError, apiFetch } from '@/lib/api';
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
const queueKey = ['mod-reports'] as const;
const button = 'min-h-11 rounded-lg px-4 font-bold disabled:opacity-50';
const field = 'min-h-11 rounded-lg border border-line bg-surface px-3 text-base text-ink';

export default function ModerationPage() {
  const { data: me, isPending } = useMe();
  const allowed = me?.role === 'MODERATOR' || me?.role === 'ADMIN';
  const q = useQuery({
    queryKey: queueKey,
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
          {q.isPending && <p className="text-muted">Đang tải...</p>}
          {q.isError && <ErrorNote>{q.error instanceof ApiError ? q.error.message : 'Không tải được hàng đợi báo cáo.'}</ErrorNote>}
          {q.isSuccess && q.data.items.length === 0 && <p data-testid="queue-empty" className="text-muted">Không có báo cáo nào đang chờ.</p>}
          <ul className="flex flex-col gap-3">
            {q.data?.items.map((r) => (
              <ReportItem key={r.id} report={r} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function ReportItem({ report }: { report: ReportDto }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [context, setContext] = useState<ReportContextDto | null>(null);
  const [restricting, setRestricting] = useState(false);
  const [feature, setFeature] = useState<RestrictionFeature>('POST');
  const [hours, setHours] = useState(24);
  const canHide = report.targetType !== 'USER';

  async function act(path: string, body: object) {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/moderation/reports/${report.id}/${path}`, { method: 'POST', body: JSON.stringify(body) });
      await qc.invalidateQueries({ queryKey: queueKey });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không xử lý được báo cáo.');
      setBusy(false);
    }
  }

  async function loadContext() {
    setError(null);
    try {
      setContext(await apiFetch<ReportContextDto>(`/moderation/reports/${report.id}/context`));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không tải được ngữ cảnh.');
    }
  }

  return (
    <li data-testid="report" className="flex flex-col gap-2 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-4">
      <p className="flex flex-wrap items-center gap-x-2">
        <span className="rounded-full border border-info px-2 text-sm text-ink">{TARGET_LABELS[report.targetType]}</span>
        <span className="text-sm text-muted">
          {report.reporter.name} báo cáo, {formatRelative(report.createdAt)}
        </span>
      </p>
      <p>
        <span className="font-bold">Lý do: </span>
        <span className="break-words whitespace-pre-wrap">{report.reason}</span>
      </p>
      <blockquote className="rounded-lg border-l-4 border-accent bg-canvas p-3 break-words whitespace-pre-wrap text-ink">
        <span data-testid="report-summary">{report.target.summary}</span>
        {report.target.authorName && <span className="mt-1 block text-sm text-muted">Tác giả: {report.target.authorName}</span>}
      </blockquote>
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
      {error && <ErrorNote>{error}</ErrorNote>}
      {restricting && (
        <form
          className="flex flex-col gap-2 rounded-lg border border-line p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void act('restrict', { feature, durationHours: hours });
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
          <button type="submit" disabled={busy} className={`${button} bg-accent text-brand`}>
            Áp dụng hạn chế
          </button>
        </form>
      )}
      <div className="flex flex-wrap gap-2">
        {canHide && (
          <button type="button" disabled={busy} onClick={() => void act('hide', {})} className={`${button} bg-accent text-brand`}>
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
