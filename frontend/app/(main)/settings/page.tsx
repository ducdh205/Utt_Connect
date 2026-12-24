'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { isStaff } from '@utt/shared';
import { apiFetch, errorMessage } from '@/lib/api';
import { PushToggle } from '@/components/settings/PushToggle';
import { ThemePicker } from '@/components/settings/ThemePicker';
import { LogoutButton } from '@/components/shell/LogoutButton';
import { BlockedList } from '@/components/settings/BlockedList';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { LoadState } from '@/components/ui/LoadState';
import { TextSkeleton } from '@/components/ui/Skeleton';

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

const fieldClass = 'min-h-11 w-full rounded-lg border border-field bg-surface px-3 text-base text-ink';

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

/** Giữ lựa chọn riêng từ lúc mở, nên làm mới ngầm không đụng tới chỗ đang sửa. */
function SettingsForm({ initial }: { initial: Me }) {
  const [me, setMe] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Bản máy chủ vừa nhận. Đang lưu mà đổi thêm thì khác bản đang hiện, nên không báo là đã lưu. */
  const [saved, setSaved] = useState<Me | null>(null);
  const change = (patch: Partial<Me>) => {
    setMe({ ...me, ...patch });
    setError(null);
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!me.quietFrom !== !me.quietTo) return setError('Hãy điền cả hai ô Từ và Đến, hoặc để trống cả hai để tắt giờ yên lặng.');
    setError(null);
    setSaved(null);
    setBusy(true);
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
      setSaved(me);
    } catch (err) {
      setError(errorMessage(err, 'Không lưu được cài đặt.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} data-testid="settings-form" className="flex flex-col gap-4 rounded-2xl bg-surface p-4">
      <p className="break-words">
        <span className="font-bold">{me.name}</span>
        <br />
        <span className="text-sm text-muted">{me.email}</span>
      </p>
      <div className="flex flex-col gap-1">
        <PolicySelect
          label="Ai được nhắn tin cho bạn"
          value={me.messagePolicy}
          onChange={(messagePolicy) => change({ messagePolicy })}
        />
        <p className="text-sm text-muted">Người xem tin bán ở Chợ và bài ở Cộng đồng của bạn vẫn nhắn được cho bạn.</p>
      </div>
      <PolicySelect
        label="Ai được xem hồ sơ của bạn"
        value={me.profilePolicy}
        onChange={(profilePolicy) => change({ profilePolicy })}
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1">Giờ yên lặng (giờ Việt Nam)</legend>
        <div className="flex flex-wrap gap-3">
          <label className="flex min-w-0 flex-1 basis-28 flex-col gap-1">
            <span className="text-sm text-muted">Từ</span>
            <input
              type="time"
              value={me.quietFrom ?? ''}
              onChange={(e) => change({ quietFrom: e.target.value || null })}
              className={fieldClass}
            />
          </label>
          <label className="flex min-w-0 flex-1 basis-28 flex-col gap-1">
            <span className="text-sm text-muted">Đến</span>
            <input
              type="time"
              value={me.quietTo ?? ''}
              onChange={(e) => change({ quietTo: e.target.value || null })}
              className={fieldClass}
            />
          </label>
        </div>
      </fieldset>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!error && saved === me && <p role="status">Đã lưu cài đặt.</p>}
      <Button type="submit" busy={busy} busyLabel="Đang lưu…">
        Lưu cài đặt
      </Button>
    </form>
  );
}

export default function SettingsPage() {
  // Mở trang là lấy bản mới, đang mở thì không tự tải lại.
  const q = useQuery({ queryKey: ['settings'], queryFn: () => apiFetch<Me>('/me'), staleTime: Infinity, gcTime: 0 });
  const me = q.data;
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Cài đặt</h1>
      <LoadState compact q={q} label="Đang tải cài đặt…" message="Không tải được cài đặt.">
        <Card className="p-4">
          <TextSkeleton lines={6} />
        </Card>
      </LoadState>
      {me && <SettingsForm initial={me} />}
      <nav aria-label="Cộng đồng" className="flex flex-col gap-2 rounded-2xl bg-surface p-4">
        <Link href="/community" className="flex min-h-11 items-center text-lg font-bold text-brand underline">
          Cộng đồng: bạn học, gia sư, phòng trọ, việc làm
        </Link>
      </nav>
      <ThemePicker />
      <PushToggle />
      {me && isStaff(me.role) && (
        <nav aria-label="Công cụ quản trị" className="flex flex-col gap-2 rounded-2xl bg-surface p-4">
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
      <LogoutButton variant="outline" className="bg-surface" />
    </section>
  );
}
