'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { LoadState } from '@/components/ui/LoadState';
import { Skeleton } from '@/components/ui/Skeleton';
import { errorMessage } from '@/lib/api';
import { disablePush, enablePush, pushQuery, type PushState } from '@/lib/push';

/** Máy này đang thế nào và phải làm gì tiếp. */
const EXPLAIN: Record<PushState, string> = {
  on: 'Máy này đang nhận thông báo.',
  off: 'Máy này đang tắt thông báo nên không hiện gì, kể cả loại bạn chọn “Báo ra màn hình”.',
  denied: 'Trình duyệt đang chặn thông báo của UTT Connect. Hãy cho phép lại trong cài đặt trình duyệt.',
  unsupported: 'Trình duyệt này chưa hỗ trợ thông báo. Hãy cập nhật, hoặc mở bằng Chrome, Edge hay Firefox bản mới.',
  'ios-browser': 'Trên iPhone, hãy thêm UTT Connect vào màn hình chính rồi mở lại từ đó để bật thông báo.',
};

/** Bật tắt thông báo ra màn hình của riêng máy đang dùng. */
export function PushToggle() {
  const q = useQuery(pushQuery);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const on = q.data === 'on';
  const canToggle = on || q.data === 'off';

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      await (on ? disablePush() : enablePush());
    } catch (e) {
      setError(errorMessage(e, `Không ${on ? 'tắt' : 'bật'} được thông báo. Hãy thử lại.`));
    }
    await q.refetch();
    setBusy(false);
  }

  return (
    <Card as="section" aria-labelledby="push-here" className="flex flex-col gap-2 p-4" data-testid="push-toggle">
      <h2 id="push-here" className="text-lg font-bold text-brand">
        Thông báo trên máy này
      </h2>
      {q.data === undefined ? (
        <LoadState
          compact
          q={q}
          label="Đang xem máy này có nhận thông báo không…"
          message="Chưa kiểm tra được máy này có nhận thông báo không."
        >
          <Skeleton className="h-11 w-full rounded-lg" />
        </LoadState>
      ) : (
        <>
          <p role="status">{EXPLAIN[q.data]}</p>
          {error && <ErrorNote>{error}</ErrorNote>}
          {canToggle && (
            <Button variant={on ? 'outline' : 'primary'} busy={busy} onClick={() => void toggle()}>
              {on ? 'Tắt thông báo' : 'Bật thông báo'}
            </Button>
          )}
        </>
      )}
      <p className="text-sm text-muted">
        {canToggle
          ? 'Nút này chỉ cho máy đang dùng, các lựa chọn bên dưới áp dụng cho mọi máy của bạn. Đừng bật trên máy dùng chung.'
          : 'Các lựa chọn bên dưới áp dụng cho mọi máy của bạn.'}
      </p>
    </Card>
  );
}
