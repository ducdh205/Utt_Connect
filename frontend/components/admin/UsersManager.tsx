'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ROLES, type AdminUserDto } from '@utt/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { ROLE_LABELS } from '@/lib/labels';
import { AdminCard } from './AdminCard';

const field = 'min-h-11 rounded-lg border border-field bg-surface px-3 text-base text-ink';

const STATUS_LABELS: Record<string, string> = { ACTIVE: 'Đang hoạt động', PENDING: 'Chờ duyệt', LOCKED: 'Đã khóa' };

type PendingAction =
  { kind: 'role'; user: AdminUserDto; role: string } | { kind: 'lock' | 'unlock'; user: AdminUserDto };

export function UsersManager() {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [users, setUsers] = useState<AdminUserDto[] | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [lockReason, setLockReason] = useState('');
  const qc = useQueryClient();

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setBusy(true);
    try {
      setUsers((await apiFetch<{ items: AdminUserDto[] }>(`/admin/users?q=${encodeURIComponent(text)}`)).items);
    } catch (err) {
      setMessage({ ok: false, text: errorMessage(err, 'Không tìm được người dùng.') });
    } finally {
      setBusy(false);
    }
  }

  async function run(p: PendingAction) {
    const patch = (u: AdminUserDto) => setUsers((list) => list?.map((x) => (x.id === u.id ? u : x)) ?? null);
    if (p.kind === 'role') {
      await apiFetch(`/admin/users/${p.user.id}/role`, { method: 'PATCH', body: JSON.stringify({ role: p.role }) });
      patch({ ...p.user, role: p.role });
      setMessage({
        ok: true,
        text: `Đã đổi vai trò của ${p.user.name} thành ${ROLE_LABELS[p.role as keyof typeof ROLE_LABELS]}.`,
      });
    } else {
      await apiFetch(`/admin/users/${p.user.id}/${p.kind}`, {
        method: 'POST',
        body: JSON.stringify(p.kind === 'lock' ? { reason: lockReason } : {}),
      });
      patch({ ...p.user, status: p.kind === 'lock' ? 'LOCKED' : 'ACTIVE' });
      setMessage({
        ok: true,
        text: p.kind === 'lock' ? `Đã khóa tài khoản ${p.user.name}.` : `Đã mở khóa tài khoản ${p.user.name}.`,
      });
    }
    void qc.invalidateQueries({ queryKey: ['admin-audit'] });
  }

  return (
    <AdminCard title="Người dùng">
      <form onSubmit={(e) => void search(e)} className="flex flex-wrap gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Tìm người dùng"
          placeholder="Tên, email hoặc mã sinh viên"
          className={`${field} min-w-0 flex-1 basis-40`}
        />
        <Button type="submit" busy={busy} busyLabel="">
          Tìm
        </Button>
      </form>
      {message && (message.ok ? <p role="status">{message.text}</p> : <ErrorNote>{message.text}</ErrorNote>)}
      {users && users.length === 0 && <p className="text-muted">Không tìm thấy ai.</p>}
      <ul className="flex flex-col">
        {users?.map((u) => (
          <li
            key={u.id}
            data-testid="role-user"
            className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2 first:border-t-0"
          >
            <span className="min-w-0 flex-1 basis-40">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-bold break-words">{u.name}</span>
                <span
                  className={`rounded-full px-2 text-xs font-semibold ${u.status === 'LOCKED' ? 'bg-ink text-surface' : 'bg-brand-soft text-brand'}`}
                >
                  {STATUS_LABELS[u.status] ?? u.status}
                </span>
              </span>
              <span className="block truncate text-sm text-muted">
                {u.email}
                {u.studentCode ? ` · ${u.studentCode}` : ''}
                {u.department ? ` · ${u.department}` : ''}
              </span>
            </span>
            <span className="flex max-w-full flex-wrap gap-2">
              <select
                aria-label={`Vai trò của ${u.name}`}
                value={u.role}
                onChange={(e) => setPending({ kind: 'role', user: u, role: e.target.value })}
                className={`${field} max-w-full`}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
              {u.role !== 'ADMIN' && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setLockReason('');
                    setPending({ kind: u.status === 'LOCKED' ? 'unlock' : 'lock', user: u });
                  }}
                >
                  {u.status === 'LOCKED' ? 'Mở khóa' : 'Khóa'}
                </Button>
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
        confirmLabel={
          pending?.kind === 'role' ? 'Đổi vai trò' : pending?.kind === 'lock' ? 'Khóa tài khoản' : 'Mở khóa'
        }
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
              <input
                value={lockReason}
                onChange={(e) => setLockReason(e.target.value)}
                maxLength={500}
                className={field}
              />
            </label>
          </>
        )}
        {pending?.kind === 'unlock' && <p>Người này đăng nhập và dùng lại được như bình thường.</p>}
      </ConfirmDialog>
    </AdminCard>
  );
}
