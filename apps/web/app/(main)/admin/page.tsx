'use client';

import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { RESTRICTION_LABELS, ROLES, type AdminStatsDto, type AdminUserDto, type AuditLogDto, type Page, type PendingUserDto } from '@utt/shared';
import { useState } from 'react';
import { RosterImport } from '@/components/classes/RosterImport';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { useMe } from '@/lib/chat';
import { formatRelative } from '@/lib/time';

const ROLE_LABELS: Record<(typeof ROLES)[number], string> = {
  STUDENT: 'Sinh viên',
  LECTURER: 'Giảng viên',
  MODERATOR: 'Điều hành viên',
  ADMIN: 'Quản trị viên',
};
const field = 'min-h-11 rounded-lg border border-line bg-surface px-3 text-base text-ink';
const errorText = (e: unknown, fallback: string) => (errorMessage(e, fallback));

export default function AdminPage() {
  const { data: me, isPending } = useMe();

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Quản trị</h1>
      {isPending ? (
        <p className="text-muted">Đang tải...</p>
      ) : me?.role === 'ADMIN' ? (
        <>
          <StatTiles />
          <PendingUsers />
          <UsersManager />
          <AuditLog />
          <RosterImport />
        </>
      ) : (
        <p role="alert">Chỉ quản trị viên mới được vào trang này.</p>
      )}
    </section>
  );
}

function StatTiles() {
  const q = useQuery({ queryKey: ['admin-stats'], queryFn: () => apiFetch<AdminStatsDto>('/admin/stats') });
  const tiles: { key: keyof AdminStatsDto; label: string }[] = [
    { key: 'weeklyActiveUsers', label: 'Người dùng tuần này' },
    { key: 'sections', label: 'Lớp học phần' },
    { key: 'pendingReports', label: 'Báo cáo chờ xử lý' },
  ];
  if (q.isError) return <ErrorNote>{errorText(q.error, 'Không tải được số liệu.')}</ErrorNote>;
  return (
    <div className="grid grid-cols-3 gap-2" data-testid="stat-tiles">
      {tiles.map((t) => (
        <div key={t.key} data-testid={`stat-${t.key}`} className="flex flex-col items-center justify-between gap-1 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-3 text-center">
          <span className="text-3xl font-bold text-brand">{q.data ? q.data[t.key] : '–'}</span>
          <span className="text-sm text-muted">{t.label}</span>
        </div>
      ))}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-4">
      <h2 className="text-lg font-bold text-brand">{title}</h2>
      {children}
    </section>
  );
}

function PendingUsers() {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['admin-pending'], queryFn: () => apiFetch<Page<PendingUserDto>>('/admin/pending-users') });

  async function approve(u: PendingUserDto) {
    setError(null);
    try {
      await apiFetch(`/admin/users/${u.id}/approve`, { method: 'POST' });
      await qc.invalidateQueries({ queryKey: ['admin-pending'] });
    } catch (e) {
      setError(errorText(e, 'Không duyệt được tài khoản.'));
    }
  }

  return (
    <Card title="Tài khoản chờ duyệt">
      {error && <ErrorNote>{error}</ErrorNote>}
      {q.isSuccess && q.data.items.length === 0 && <p className="text-muted">Không có tài khoản nào chờ duyệt.</p>}
      <ul className="flex flex-col">
        {q.data?.items.map((u) => (
          <li key={u.id} data-testid="pending-user" className="flex items-center justify-between gap-2 border-t border-line first:border-t-0">
            <span className="min-w-0 py-2">
              <span className="block truncate font-bold">{u.name}</span>
              <span className="block truncate text-sm text-muted">{u.email}</span>
            </span>
            <button type="button" onClick={() => void approve(u)} className="min-h-11 shrink-0 rounded-lg bg-accent px-4 font-bold text-on-accent">
              Duyệt
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

const STATUS_LABELS: Record<string, string> = { ACTIVE: 'Đang hoạt động', PENDING: 'Chờ duyệt', LOCKED: 'Đã khóa' };

type PendingAction = { kind: 'role'; user: AdminUserDto; role: string } | { kind: 'lock' | 'unlock'; user: AdminUserDto };

function UsersManager() {
  const [text, setText] = useState('');
  const [users, setUsers] = useState<AdminUserDto[] | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [lockReason, setLockReason] = useState('');
  const qc = useQueryClient();

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    try {
      setUsers((await apiFetch<{ items: AdminUserDto[] }>(`/admin/users?q=${encodeURIComponent(text)}`)).items);
    } catch (err) {
      setMessage({ ok: false, text: errorText(err, 'Không tìm được người dùng.') });
    }
  }

  async function run(p: PendingAction) {
    const patch = (u: AdminUserDto) => setUsers((list) => list?.map((x) => (x.id === u.id ? u : x)) ?? null);
    if (p.kind === 'role') {
      await apiFetch(`/admin/users/${p.user.id}/role`, { method: 'PATCH', body: JSON.stringify({ role: p.role }) });
      patch({ ...p.user, role: p.role });
      setMessage({ ok: true, text: `Đã đổi vai trò của ${p.user.name} thành ${ROLE_LABELS[p.role as keyof typeof ROLE_LABELS]}.` });
    } else {
      await apiFetch(`/admin/users/${p.user.id}/${p.kind}`, { method: 'POST', body: JSON.stringify(p.kind === 'lock' ? { reason: lockReason } : {}) });
      patch({ ...p.user, status: p.kind === 'lock' ? 'LOCKED' : 'ACTIVE' });
      setMessage({ ok: true, text: p.kind === 'lock' ? `Đã khóa tài khoản ${p.user.name}.` : `Đã mở khóa tài khoản ${p.user.name}.` });
    }
    void qc.invalidateQueries({ queryKey: ['admin-audit'] });
  }

  return (
    <Card title="Người dùng">
      <form onSubmit={(e) => void search(e)} className="flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} aria-label="Tìm người dùng" placeholder="Tên, email hoặc mã sinh viên" className={`${field} min-w-0 flex-1`} />
        <button type="submit" className="min-h-11 rounded-lg bg-accent px-4 font-bold text-on-accent">
          Tìm
        </button>
      </form>
      {message && (message.ok ? <p role="status">{message.text}</p> : <ErrorNote>{message.text}</ErrorNote>)}
      {users && users.length === 0 && <p className="text-muted">Không tìm thấy ai.</p>}
      <ul className="flex flex-col">
        {users?.map((u) => (
          <li key={u.id} data-testid="role-user" className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2 first:border-t-0">
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-bold">{u.name}</span>
                <span className={`rounded-full px-2 text-xs font-semibold ${u.status === 'LOCKED' ? 'bg-ink text-surface' : u.status === 'PENDING' ? 'bg-accent text-on-accent' : 'bg-brand-soft text-brand'}`}>
                  {STATUS_LABELS[u.status] ?? u.status}
                </span>
              </span>
              <span className="block truncate text-sm text-muted">
                {u.email}
                {u.studentCode ? ` · ${u.studentCode}` : ''}
                {u.department ? ` · ${u.department}` : ''}
              </span>
            </span>
            <span className="flex shrink-0 gap-2">
              <select
                aria-label={`Vai trò của ${u.name}`}
                value={u.role}
                onChange={(e) => setPending({ kind: 'role', user: u, role: e.target.value })}
                className={field}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
              {u.role !== 'ADMIN' && (
                <button
                  type="button"
                  onClick={() => {
                    setLockReason('');
                    setPending({ kind: u.status === 'LOCKED' ? 'unlock' : 'lock', user: u });
                  }}
                  className="min-h-11 rounded-lg border border-brand bg-surface px-3 font-bold text-brand"
                >
                  {u.status === 'LOCKED' ? 'Mở khóa' : 'Khóa'}
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={pending !== null}
        title={
          pending?.kind === 'role'
            ? `Đổi vai trò của ${pending.user.name}?`
            : pending?.kind === 'lock'
              ? `Khóa tài khoản ${pending.user.name}?`
              : `Mở khóa tài khoản ${pending?.user.name ?? ''}?`
        }
        confirmLabel={pending?.kind === 'role' ? 'Đổi vai trò' : pending?.kind === 'lock' ? 'Khóa tài khoản' : 'Mở khóa'}
        errorFallback="Không thực hiện được thao tác."
        onClose={() => setPending(null)}
        onConfirm={() => (pending ? run(pending) : Promise.resolve())}
      >
        {pending?.kind === 'role' && (
          <p>
            Từ <strong>{ROLE_LABELS[pending.user.role as keyof typeof ROLE_LABELS]}</strong> thành{' '}
            <strong>{ROLE_LABELS[pending.role as keyof typeof ROLE_LABELS]}</strong>.
            {pending.role === 'ADMIN' && ' Quản trị viên có toàn quyền với hệ thống, kể cả đổi vai trò người khác.'}
            {pending.role === 'MODERATOR' && ' Điều hành viên xem được báo cáo, ẩn nội dung và hạn chế người dùng.'}
          </p>
        )}
        {pending?.kind === 'lock' && (
          <>
            <p>Người này bị đăng xuất khỏi mọi thiết bị ngay và không đăng nhập lại được cho tới khi mở khóa.</p>
            <label className="flex flex-col gap-1">
              <span className="text-sm text-muted">Lý do (lưu vào nhật ký)</span>
              <input value={lockReason} onChange={(e) => setLockReason(e.target.value)} maxLength={500} className={field} />
            </label>
          </>
        )}
        {pending?.kind === 'unlock' && <p>Người này đăng nhập và dùng lại được như bình thường.</p>}
      </ConfirmDialog>
    </Card>
  );
}

const ROLE_OR_KEY = (v: unknown) => (typeof v === 'string' && v in ROLE_LABELS ? ROLE_LABELS[v as keyof typeof ROLE_LABELS] : String(v ?? ''));
const FEATURE_LABEL = (v: unknown) => (typeof v === 'string' && v in RESTRICTION_LABELS ? RESTRICTION_LABELS[v as keyof typeof RESTRICTION_LABELS] : String(v ?? ''));

/** Câu tiếng Việt cho từng hành động trong nhật ký; hành động lạ thì hiện mã gốc. */
function describeAudit(r: AuditLogDto): string {
  const m = r.meta ?? {};
  const map: Record<string, string> = {
    'user.role_change': `Đổi vai trò: ${ROLE_OR_KEY(m.from)} → ${ROLE_OR_KEY(m.to)}`,
    'user.approve': 'Duyệt tài khoản',
    'user.lock': `Khóa tài khoản${m.reason ? ` (${String(m.reason)})` : ''}`,
    'user.unlock': 'Mở khóa tài khoản',
    'user.restrict': `Hạn chế ${FEATURE_LABEL(m.feature)}`,
    'user.unrestrict': `Gỡ hạn chế ${FEATURE_LABEL(m.feature)}`,
    'report.resolve': m.status === 'DISMISSED' ? 'Bỏ qua báo cáo' : 'Xử lý báo cáo',
    'report.context_view': 'Xem ngữ cảnh tin nhắn bị báo cáo',
    'roster.apply': 'Áp dụng danh sách lớp',
    'section.leader': 'Đổi lớp trưởng',
  };
  if (map[r.action]) return map[r.action];
  const [kind, verb] = r.action.split('.');
  const noun: Record<string, string> = {
    post: 'bài viết', comment: 'bình luận', message: 'tin nhắn', listing: 'tin bán', document: 'tài liệu', question: 'câu hỏi', answer: 'câu trả lời',
    study_post: 'bài bạn học', classified: 'tin rao vặt', course_review: 'kinh nghiệm môn',
  };
  const verbs: Record<string, string> = { hide: 'Ẩn', unhide: 'Bỏ ẩn', remove: 'Gỡ' };
  return verbs[verb] && noun[kind] ? `${verbs[verb]} ${noun[kind]}` : r.action;
}

function AuditLog() {
  const q = useInfiniteQuery({
    queryKey: ['admin-audit'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => apiFetch<Page<AuditLogDto>>(`/admin/audit?limit=20${pageParam ? `&cursor=${pageParam}` : ''}`),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const rows = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <Card title="Nhật ký thao tác">
      {q.isError && <ErrorNote>{errorText(q.error, 'Không tải được nhật ký.')}</ErrorNote>}
      {q.isSuccess && rows.length === 0 && <p className="text-muted">Chưa có thao tác nào.</p>}
      <ul className="flex flex-col">
        {rows.map((r) => (
          <li key={r.id} data-testid="audit-row" className="flex flex-col border-t border-line py-2 first:border-t-0">
            <span className="font-bold break-words">{describeAudit(r)}</span>
            <span className="text-sm text-muted">
              {r.actor.name}, {formatRelative(r.createdAt)}
            </span>
          </li>
        ))}
      </ul>
      {q.hasNextPage && (
        <button type="button" onClick={() => void q.fetchNextPage()} disabled={q.isFetchingNextPage} className="min-h-11 font-bold text-brand underline">
          Xem thêm
        </button>
      )}
    </Card>
  );
}
