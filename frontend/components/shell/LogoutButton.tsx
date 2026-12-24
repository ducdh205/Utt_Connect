'use client';

import { LogOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { logout } from '@/lib/session';

/** Nút Đăng xuất dùng ở mọi nơi: có trạng thái chờ; chưa thoát được thì báo ngay trên nút và bấm lại được. */
export function LogoutButton(props: Pick<React.ComponentProps<typeof Button>, 'variant' | 'className'>) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  // Lời báo đẩy nút xuống: cuộn để nút vẫn nằm trên thanh dưới.
  useEffect(() => {
    if (failed) root.current?.scrollIntoView({ block: 'nearest' });
  }, [failed]);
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
          setBusy(true);
          setFailed(false);
          logout().catch(() => {
            setBusy(false);
            setFailed(true);
          });
        }}
      >
        <LogOut size={20} aria-hidden />
        Đăng xuất
      </Button>
    </div>
  );
}
