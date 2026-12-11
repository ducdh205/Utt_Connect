'use client';

import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { ROLES, type AdminStatsDto, type AuditLogDto, type Page, type PendingUserDto, type PersonDto } from '@utt/shared';
import { useState } from 'react';
import { RosterImport } from '@/components/classes/RosterImport';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { ApiError, apiFetch } from '@/lib/api';
import { useMe } from '@/lib/chat';
import { formatRelative } from '@/lib/time';

const ROLE_LABELS: Record<(typeof ROLES)[number], string> = {
  STUDENT: 'Sinh viên',
  LECTURER: 'Giảng viên',
  MODERATOR: 'Điều hành viên',
  ADMIN: 'Quản trị viên',
};
const field = 'min-h-11 rounded-lg border border-line bg-surface px-3 text-base text-ink';
const errorText = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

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
          <RolesManager />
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
            <button type="button" onClick={() => void approve(u)} className="min-h-11 shrink-0 rounded-lg bg-accent px-4 font-bold text-brand">
              Duyệt
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function RolesManager() {
  const [text, setText] = useState('');
  const [people, setPeople] = useState<PersonDto[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const qc = useQueryClient();

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    try {
      setPeople((await apiFetch<{ items: PersonDto[] }>(`/admin/users?q=${encodeURIComponent(text)}`)).items);
    } catch (err) {
      setMessage({ ok: false, text: errorText(err, 'Không tìm được người dùng.') });
    }
  }

  async function setRole(p: PersonDto, role: string) {
    setMessage(null);
    try {
      await apiFetch(`/admin/users/${p.id}/role`, { method: 'PATCH', body: JSON.stringify({ role }) });
      setPeople((list) => list.map((x) => (x.id === p.id ? { ...x, role: role as PersonDto['role'] } : x)));
      setMessage({ ok: true, text: `Đã đổi vai trò của ${p.name} thành ${ROLE_LABELS[role as keyof typeof ROLE_LABELS]}.` });
      void qc.invalidateQueries({ queryKey: ['admin-audit'] });
    } catch (err) {
      setMessage({ ok: false, text: errorText(err, 'Không đổi được vai trò.') });
    }
  }

  return (
    <Card title="Vai trò người dùng">
      <form onSubmit={(e) => void search(e)} className="flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} aria-label="Tìm người dùng" placeholder="Tên hoặc mã sinh viên" className={`${field} min-w-0 flex-1`} />
        <button type="submit" className="min-h-11 rounded-lg bg-accent px-4 font-bold text-brand">
          Tìm
        </button>
      </form>
      {message && (message.ok ? <p role="status">{message.text}</p> : <ErrorNote>{message.text}</ErrorNote>)}
      <ul className="flex flex-col">
        {people.map((p) => (
          <li key={p.id} data-testid="role-user" className="flex items-center justify-between gap-2 border-t border-line first:border-t-0">
            <span className="min-w-0 truncate py-2 font-bold">{p.name}</span>
            <select aria-label={`Vai trò của ${p.name}`} value={p.role} onChange={(e) => void setRole(p, e.target.value)} className={`${field} shrink-0`}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
    </Card>
  );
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
            <span className="font-bold break-words">{r.action}</span>
            <span className="text-sm text-muted">
              {r.actor.name}, {formatRelative(r.createdAt)}, {r.targetType}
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
