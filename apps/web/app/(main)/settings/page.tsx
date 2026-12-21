'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { BlockedUserDto } from '@utt/shared';
import { ApiError, apiFetch } from '@/lib/api';
import { PushToggle } from '@/components/settings/PushToggle';
import { logout as endSession } from '@/lib/session';

type Policy = 'EVERYONE' | 'CLASSMATES' | 'NOBODY';

interface Me {
  role: 'STUDENT' | 'LECTURER' | 'MODERATOR' | 'ADMIN';
  name: string;
  email: string;
  messagePolicy: Policy;
  profilePolicy: Policy;
  quietFrom: string | null;
  quietTo: string | null;
}

const POLICY_LABELS: Record<Policy, string> = {
  EVERYONE: 'Mọi người',
  CLASSMATES: 'Người chung lớp',
  NOBODY: 'Không ai',
};

const fieldClass = 'min-h-11 w-full rounded-lg border border-line bg-surface px-3 text-base text-ink';

function PolicySelect({ label, value, onChange }: { label: string; value: Policy; onChange: (v: Policy) => void }) {
  return (
    <label className="flex flex-col gap-1">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as Policy)} className={fieldClass}>
        {(Object.keys(POLICY_LABELS) as Policy[]).map((p) => (
          <option key={p} value={p}>
            {POLICY_LABELS[p]}
          </option>
        ))}
      </select>
    </label>
  );
}

function BlockedList() {
  const [items, setItems] = useState<BlockedUserDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    apiFetch<{ items: BlockedUserDto[] }>('/blocks')
      .then((r) => setItems(r.items))
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : 'Không tải được danh sách chặn.'));
  }, []);
  useEffect(load, [load]);

  async function unblock(u: BlockedUserDto) {
    setError(null);
    try {
      await apiFetch(`/blocks/${u.userId}`, { method: 'DELETE' });
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không bỏ chặn được.');
    }
  }

  return (
    <section aria-labelledby="blocked-h" className="flex flex-col gap-2 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-4">
      <h2 id="blocked-h" className="text-lg font-bold text-brand">
        Người đã chặn
      </h2>
      {error && <p role="alert">{error}</p>}
      {items && items.length === 0 && <p className="text-muted">Bạn chưa chặn ai.</p>}
      <ul className="flex flex-col">
        {items?.map((u) => (
          <li key={u.userId} data-testid="blocked-user" className="flex items-center justify-between gap-2 border-t border-line first:border-t-0">
            <span className="min-w-0 truncate">{u.name}</span>
            <button type="button" onClick={() => void unblock(u)} className="min-h-11 shrink-0 px-3 font-bold text-brand underline">
              Bỏ chặn
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function SettingsPage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    apiFetch<Me>('/me')
      .then(setMe)
      .catch((e: unknown) => setMessage({ ok: false, text: e instanceof ApiError ? e.message : 'Không tải được cài đặt.' }));
  }, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!me) return;
    setMessage(null);
    try {
      await apiFetch('/me/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          messagePolicy: me.messagePolicy,
          profilePolicy: me.profilePolicy,
          quietFrom: me.quietFrom || null,
          quietTo: me.quietTo || null,
        }),
      });
      setMessage({ ok: true, text: 'Đã lưu cài đặt.' });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof ApiError ? err.message : 'Không lưu được cài đặt.' });
    }
  }

  async function logout() {
    await endSession();
    router.replace('/login');
  }

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Cài đặt</h1>
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className="rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-3">
          {message.text}
        </p>
      )}
      {me && (
        <form onSubmit={save} className="flex flex-col gap-4 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-4">
          <p>
            <span className="font-bold">{me.name}</span>
            <br />
            <span className="text-sm text-muted">{me.email}</span>
          </p>
          <PolicySelect label="Ai được nhắn tin cho bạn" value={me.messagePolicy} onChange={(v) => setMe({ ...me, messagePolicy: v })} />
          <PolicySelect label="Ai được xem hồ sơ của bạn" value={me.profilePolicy} onChange={(v) => setMe({ ...me, profilePolicy: v })} />
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1">Giờ yên lặng (giờ Việt Nam)</legend>
            <div className="flex gap-3">
              <label className="flex flex-1 flex-col gap-1">
                <span className="text-sm text-muted">Từ</span>
                <input
                  type="time"
                  value={me.quietFrom ?? ''}
                  onChange={(e) => setMe({ ...me, quietFrom: e.target.value || null })}
                  className={fieldClass}
                />
              </label>
              <label className="flex flex-1 flex-col gap-1">
                <span className="text-sm text-muted">Đến</span>
                <input
                  type="time"
                  value={me.quietTo ?? ''}
                  onChange={(e) => setMe({ ...me, quietTo: e.target.value || null })}
                  className={fieldClass}
                />
              </label>
            </div>
          </fieldset>
          <button
            type="submit"
            className="flex min-h-11 w-full items-center justify-center rounded-lg bg-accent px-4 text-base font-bold text-brand"
          >
            Lưu cài đặt
          </button>
        </form>
      )}
      <nav aria-label="Cộng đồng" className="flex flex-col gap-2 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-4">
        <Link href="/community" className="flex min-h-11 items-center text-lg font-bold text-brand underline">
          Cộng đồng: bạn học, gia sư, rao vặt
        </Link>
      </nav>
      <PushToggle />
      {me && (me.role === 'MODERATOR' || me.role === 'ADMIN') && (
        <nav aria-label="Công cụ quản trị" className="flex flex-col gap-2 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-4">
          <Link href="/moderation" className="flex min-h-11 items-center text-lg font-bold text-brand underline">
            Kiểm duyệt báo cáo
          </Link>
          {me.role === 'ADMIN' && (
            <Link href="/admin" className="flex min-h-11 items-center text-lg font-bold text-brand underline">
              Quản trị hệ thống
            </Link>
          )}
        </nav>
      )}
      <BlockedList />
      <button
        type="button"
        onClick={logout}
        className="flex min-h-11 w-full items-center justify-center rounded-lg border border-brand bg-surface px-4 text-base font-bold text-brand"
      >
        Đăng xuất
      </button>
    </section>
  );
}
