'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch, errorMessage, safeNext, setLoggingOut } from '@/lib/api';

interface AuthConfig {
  demo: boolean;
  google: boolean;
  microsoft: boolean;
}

const OAUTH_ERRORS: Record<string, string> = {
  forbidden: 'Tài khoản này không thuộc nhóm được phép đăng nhập bằng cách này.',
  disabled: 'Hình thức đăng nhập này chưa được bật.',
  state: 'Phiên đăng nhập đã hết hạn, hãy thử lại.',
  failed: 'Đăng nhập không thành công, hãy thử lại.',
};

const inputClass = 'min-h-11 w-full rounded-lg border border-field bg-surface px-3 text-base text-ink';
const buttonClass =
  'flex min-h-11 w-full items-center justify-center rounded-lg bg-accent px-4 text-base font-bold text-on-accent disabled:opacity-60';

export default function LoginPage() {
  const router = useRouter();
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [email, setEmail] = useState('');
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Đã tới /login sau khi tự đăng xuất: từ đây 401 lại được xử lý như phiên mất.
    setLoggingOut(false);
    const code = new URLSearchParams(window.location.search).get('error');
    if (code) setError(OAUTH_ERRORS[code] ?? OAUTH_ERRORS.failed);
    // Đã đăng nhập sẵn (mở lại /login từ lịch sử hay dấu trang): đưa thẳng vào trong, khỏi nhập lại.
    apiFetch<{ status: string }>('/me')
      .then((me) => {
        const next = safeNext(new URLSearchParams(window.location.search).get('next'));
        router.replace(me.status === 'PENDING' ? '/pending' : (next ?? '/'));
      })
      .catch(() => undefined);
    apiFetch<AuthConfig>('/auth/config')
      .then(setConfig)
      .catch((e: unknown) => setError(errorMessage(e, 'Đã xảy ra lỗi, hãy thử lại sau.')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ user: { status: string } }>('/auth/demo', {
        method: 'POST',
        body: JSON.stringify({ email, passcode }),
      });
      const next = safeNext(new URLSearchParams(window.location.search).get('next'));
      router.replace(res.user.status === 'PENDING' ? '/pending' : (next ?? '/'));
    } catch (err) {
      setError(errorMessage(err, 'Đã xảy ra lỗi, hãy thử lại sau.'));
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-4 rounded-2xl bg-surface p-4">
      <h2 className="text-xl font-bold text-brand">Đăng nhập</h2>
      {error && (
        <p role="alert" className="rounded-lg border border-line bg-canvas p-3 text-ink">
          {error}
        </p>
      )}
      {config?.demo && (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span>Email</span>
            <input
              type="email"
              name="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span>Mã truy cập</span>
            <input
              type="password"
              name="passcode"
              autoComplete="current-password"
              required
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              className={inputClass}
            />
          </label>
          <button type="submit" disabled={busy} className={buttonClass}>
            Đăng nhập
          </button>
          <p className="text-sm text-muted">Bản dùng thử: dữ liệu sẽ bị xóa, đừng nhập thông tin cá nhân thật.</p>
        </form>
      )}
      {config && !config.demo && (
        <div className="flex flex-col gap-3">
          <a href="/api/auth/google/start" className={buttonClass}>
            Giảng viên: đăng nhập Google
          </a>
          <a href="/api/auth/microsoft/start" className={buttonClass}>
            Sinh viên: đăng nhập Microsoft
          </a>
        </div>
      )}
      {/* <a> thường: router có thể còn nhớ / là bảng tin của lần đăng nhập trước. */}
      <a href="/" className="inline-flex min-h-11 items-center justify-center font-semibold text-info hover:underline">
        Xem trang giới thiệu
      </a>
    </section>
  );
}
