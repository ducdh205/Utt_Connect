'use client';

import { TriangleAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { LoadError } from '@/components/ui/LoadError';
import { Loading } from '@/components/ui/Loading';
import { Skeleton } from '@/components/ui/Skeleton';
import { announce } from '@/lib/announce';
import { apiFetch, errorMessage, safeNext } from '@/lib/api';
import { bloom } from '@/lib/bloom';

interface AuthConfig {
  demo: boolean;
  google: boolean;
  microsoft: boolean;
}

/** Lý do ghi ở ?error=: máy chủ trả về từ Google, Microsoft; `ended` do lib/api.ts khi phiên không còn. */
const ERRORS: Record<string, string> = {
  ended: 'Máy này đã được đăng xuất. Hãy đăng nhập lại.',
  forbidden: 'Tài khoản này không thuộc nhóm được phép đăng nhập bằng cách này.',
  disabled: 'Hình thức đăng nhập này chưa được bật.',
  state: 'Phiên đăng nhập đã hết hạn, hãy thử lại.',
  failed: 'Đăng nhập không thành công, hãy thử lại.',
};

/** Trang sau chưa tới sau chừng này thì thôi đợi và báo lỗi. */
const ENTER_TIMEOUT_MS = 10_000;

/** Lời nhắc của từng ô, để trống nếu điền đúng. */
const CHECKS = {
  email: (v: string) => (/^\S+@\S+$/.test(v.trim()) ? '' : 'Nhập email, ví dụ ten@truong.edu.vn'),
  passcode: (v: string) => (v ? '' : 'Nhập mã truy cập được cấp'),
};
type FieldName = keyof typeof CHECKS;

const big = 'min-h-13 w-full text-[1.0625rem]';

/** Trang cần tới sau khi đăng nhập. */
function destination(status: string) {
  const next = safeNext(new URLSearchParams(window.location.search).get('next'));
  return status === 'PENDING' ? '/pending' : (next ?? '/');
}

function Field({
  label,
  hint,
  name,
  ...rest
}: { label: string; hint?: string; name: FieldName } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="font-semibold">
        {label}
      </label>
      <input
        {...rest}
        id={name}
        name={name}
        aria-invalid={!!hint}
        aria-describedby={hint ? `${name}-hint` : undefined}
        className={`min-h-13 w-full rounded-lg border bg-surface px-4 text-[1.0625rem] text-ink ${hint ? 'border-bad' : 'border-field'}`}
      />
      {hint && (
        <p id={`${name}-hint`} className="flex items-start gap-1.5 text-[0.9375rem] font-semibold text-bad">
          <TriangleAlert size={18} aria-hidden className="mt-0.5 shrink-0" />
          {hint}
        </p>
      )}
    </div>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const [config, setConfig] = useState<AuthConfig>();
  const [load, setLoad] = useState<'busy' | 'failed' | 'retrying'>('busy');
  const [denied, setDenied] = useState<string>();
  const [hints, setHints] = useState<Partial<Record<FieldName, string>>>({});
  const [error, setError] = useState<string>();
  const [sending, setSending] = useState(false);
  /** Đã đăng nhập xong, đang chờ trang này tới. */
  const [target, setTarget] = useState<string>();
  const [stuck, setStuck] = useState(false);
  const footer = useRef<HTMLDivElement>(null);

  const loadConfig = useCallback(
    () =>
      apiFetch<AuthConfig>('/auth/config')
        .then(setConfig)
        .catch(() => setLoad('failed')),
    [],
  );

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('error');
    if (code) setDenied(ERRORS[code] ?? ERRORS.failed);
    // Đã đăng nhập sẵn (mở lại /login từ lịch sử hay dấu trang): đưa thẳng vào trong, khỏi nhập lại.
    apiFetch<{ status: string }>('/me')
      .then((me) => router.replace(destination(me.status)))
      .catch(() => undefined);
    void loadConfig();
  }, [router, loadConfig]);

  // Bàn phím điện thoại đang mở thì chỗ rất thấp: kéo cả lý do lẫn nút vào tầm nhìn.
  useEffect(() => {
    if (error) footer.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);

  useEffect(() => {
    if (!target) return;
    announce('Đang vào…');
    router.replace(target);
    const clear = bloom(footer.current!.querySelector('button')!);
    const late = setTimeout(() => {
      clear();
      setStuck(true);
    }, ENTER_TIMEOUT_MS);
    // Trang này bị thay tức là trang sau đã tới.
    return () => {
      clearTimeout(late);
      clear();
    };
  }, [target, router]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending) return;
    const form = e.currentTarget;
    const values = Object.fromEntries(new FormData(form)) as Record<FieldName, string>;
    const found = { email: CHECKS.email(values.email), passcode: CHECKS.passcode(values.passcode) };
    setHints(found);
    setError(undefined);
    const wrong = found.email ? 'email' : found.passcode && 'passcode';
    if (wrong) return form.querySelector<HTMLInputElement>(`#${wrong}`)!.focus();
    setSending(true);
    try {
      const { user } = await apiFetch<{ user: { status: string } }>('/auth/demo', {
        method: 'POST',
        body: JSON.stringify({ email: values.email.trim(), passcode: values.passcode }),
      });
      setTarget(destination(user.status));
    } catch (err) {
      setError(errorMessage(err, 'Đã xảy ra lỗi, hãy thử lại sau.'));
      setSending(false);
    }
  }

  /** Ô đang bị nhắc mà sửa đúng thì bỏ lời nhắc ngay. */
  const recheck = (e: React.ChangeEvent<HTMLInputElement>) => {
    const name = e.target.name as FieldName;
    if (hints[name]) setHints({ ...hints, [name]: CHECKS[name](e.target.value) });
  };

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-2xl font-extrabold text-ink">Đăng nhập</h2>
      <noscript>
        <style>{'.loading { display: none }'}</style>
        <p className="font-semibold">
          Trang này cần bật JavaScript mới đăng nhập được. Hãy bật trong cài đặt của trình duyệt rồi tải lại trang.
        </p>
      </noscript>
      {denied && <ErrorNote>{denied}</ErrorNote>}
      {stuck ? (
        <LoadError
          message="Bạn đã đăng nhập nhưng trang chưa mở được. Hãy kiểm tra mạng rồi thử lại."
          onRetry={() => window.location.replace(target!)}
        />
      ) : config?.demo ? (
        <form noValidate inert={!!target} onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
          <Field label="Email" name="email" type="email" autoComplete="username" hint={hints.email} onChange={recheck} />
          <Field
            label="Mã truy cập"
            name="passcode"
            type="password"
            autoComplete="current-password"
            hint={hints.passcode}
            onChange={recheck}
          />
          <div ref={footer} className="flex flex-col gap-4">
            {error && <ErrorNote>{error}</ErrorNote>}
            <Button
              type="submit"
              busy={sending}
              busyLabel={target ? 'Đang vào…' : 'Đang đăng nhập…'}
              className={big}
            >
              Đăng nhập
            </Button>
          </div>
          <p className="text-sm text-muted">Bản dùng thử: dữ liệu sẽ bị xóa, đừng nhập thông tin cá nhân thật.</p>
        </form>
      ) : config ? (
        <div className="flex flex-col gap-3">
          <ButtonLink href="/api/auth/google/start" className={big}>
            Giảng viên: đăng nhập Google
          </ButtonLink>
          <ButtonLink href="/api/auth/microsoft/start" className={big}>
            Sinh viên: đăng nhập Microsoft
          </ButtonLink>
        </div>
      ) : load === 'busy' ? (
        <Loading label="Đang tải cách đăng nhập">
          <div aria-hidden className="sheen flex flex-col gap-4">
            {['w-14', 'w-24'].map((w) => (
              <div key={w} className="flex flex-col gap-1.5">
                <Skeleton className={`my-1 h-4 ${w}`} />
                <Skeleton className="h-13 rounded-lg" />
              </div>
            ))}
            <Skeleton className="h-13 rounded-lg" />
            <Skeleton className="h-10 w-4/5" />
          </div>
        </Loading>
      ) : (
        <LoadError
          message="Không tải được trang đăng nhập."
          retrying={load === 'retrying'}
          onRetry={() => {
            setLoad('retrying');
            void loadConfig();
          }}
        />
      )}
      {/* <a> thường: router có thể còn nhớ / là bảng tin của lần đăng nhập trước. */}
      <a href="/" className="inline-flex min-h-11 items-center self-start font-semibold text-info hover:underline">
        Xem trang giới thiệu
      </a>
    </section>
  );
}
