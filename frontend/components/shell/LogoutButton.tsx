'use client';

import { LogOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { getSnapshot } from '@/lib/outbox';
import { logout } from '@/lib/session';

/**
 * Nút Đăng xuất dùng ở mọi nơi: còn tin chưa gửi được thì hỏi lại, có trạng thái chờ; chưa thoát được thì báo ngay trên
 * nút và bấm lại được.
 */
export function LogoutButton(props: Pick<React.ComponentProps<typeof Button>, 'variant' | 'className'>) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(false);
  const [unsent, setUnsent] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  // Nút bị khóa lúc chờ nên mất tiêu điểm: trả lại. Lời báo đẩy nút xuống: cuộn để nút vẫn nằm trên thanh dưới.
  useEffect(() => {
    if (!failed) return;
    root.current?.querySelector('button')?.focus();
    root.current?.scrollIntoView({ block: 'nearest' });
  }, [failed]);

  function leave() {
    setBusy(true);
    setFailed(false);
    logout().catch(() => {
      setBusy(false);
      setFailed(true);
    });
  }

  return (
    <div ref={root} className="flex scroll-mb-24 flex-col gap-2">
      {failed && (
        <ErrorNote>Chưa đăng xuất được, bạn vẫn đang đăng nhập. Hãy kiểm tra mạng rồi bấm lại.</ErrorNote>
      )}
      <Button
        {...props}
        busy={busy}
        busyLabel="Đang đăng xuất…"
        onClick={() => {
          const left = getSnapshot().length;
          if (left === 0) return leave();
          setUnsent(left);
          setAsking(true);
        }}
      >
        <LogOut size={20} aria-hidden />
        Đăng xuất
      </Button>
      <ConfirmDialog
        open={asking}
        title="Đăng xuất?"
        confirmLabel="Đăng xuất"
        cancelLabel="Ở lại"
        danger
        errorFallback="Chưa đăng xuất được."
        onClose={() => setAsking(false)}
        onConfirm={async () => leave()}
      >
        <p>Còn {unsent} tin chưa gửi được. Đăng xuất thì các tin này sẽ mất.</p>
      </ConfirmDialog>
    </div>
  );
}
