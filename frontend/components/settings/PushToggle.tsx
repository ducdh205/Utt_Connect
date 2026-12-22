'use client';

import { useEffect, useState } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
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
    <div
      className="flex flex-col gap-2 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-4"
      data-testid="push-toggle"
    >
      <h2 className="font-bold text-brand">Thông báo đẩy</h2>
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
        <button
          type="button"
          disabled={busy}
          onClick={() => void toggle()}
          className={`flex min-h-11 w-full items-center justify-center rounded-lg px-4 text-base font-bold disabled:opacity-60 ${
            state === 'on' ? 'border border-brand bg-surface text-brand' : 'bg-accent text-on-accent'
          }`}
        >
          {state === 'on' ? 'Tắt thông báo' : 'Bật thông báo'}
        </button>
      )}
      {state === 'on' && <p className="text-sm text-muted">Thiết bị này đang nhận thông báo đẩy.</p>}
    </div>
  );
}
