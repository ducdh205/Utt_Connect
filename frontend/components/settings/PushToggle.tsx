'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { Loading } from '@/components/ui/Loading';
import { Skeleton } from '@/components/ui/Skeleton';
import { errorMessage } from '@/lib/api';
import { currentSubscription, disablePush, enablePush, isIos, isStandalone, pushSupported } from '@/lib/push';

type State = 'loading' | 'unsupported' | 'ios-browser' | 'denied' | 'off' | 'on';

/** Nút bật/tắt thông báo đẩy. Trên iOS chỉ hiện nút khi app đã cài lên màn hình chính (navigator.standalone). */
export function PushToggle() {
  const [state, setState] = useState<State>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isIos() && !isStandalone()) return setState('ios-browser');
    if (!pushSupported()) return setState('unsupported');
    if (Notification.permission === 'denied') return setState('denied');
    currentSubscription()
      .then((s) => setState(s ? 'on' : 'off'))
      .catch(() => setState('off'));
  }, []);

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      if (state === 'on') {
        await disablePush();
        setState('off');
      } else if (await enablePush()) {
        setState('on');
      } else {
        setState(Notification.permission === 'denied' ? 'denied' : 'off');
      }
    } catch (e) {
      setError(errorMessage(e, 'Không bật được thông báo. Hãy thử lại.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-col gap-2 p-4" data-testid="push-toggle">
      <h2 className="text-lg font-bold text-brand">Thông báo đẩy</h2>
      {state === 'loading' && (
        <Loading label="Đang xem thiết bị này có nhận thông báo không…">
          <Skeleton className="h-11 w-full rounded-lg" />
        </Loading>
      )}
      {state === 'ios-browser' && (
        <p className="text-muted">
          Trên iPhone, hãy thêm UTT Connect vào màn hình chính rồi mở lại từ đó để bật thông báo.
        </p>
      )}
      {state === 'unsupported' && <p className="text-muted">Trình duyệt này chưa hỗ trợ thông báo đẩy.</p>}
      {state === 'denied' && (
        <p className="text-muted">Bạn đã chặn thông báo. Hãy cho phép lại trong cài đặt trình duyệt.</p>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      {(state === 'off' || state === 'on') && (
        <Button variant={state === 'on' ? 'outline' : 'primary'} busy={busy} onClick={() => void toggle()}>
          {state === 'on' ? 'Tắt thông báo' : 'Bật thông báo'}
        </Button>
      )}
      {state === 'on' && <p className="text-sm text-muted">Thiết bị này đang nhận thông báo đẩy.</p>}
    </Card>
  );
}
