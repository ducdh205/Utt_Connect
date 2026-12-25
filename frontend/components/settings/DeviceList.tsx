'use client';

import type { DeviceDto } from '@utt/shared';
import { MonitorSmartphone } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { LoadState } from '@/components/ui/LoadState';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { ApiError, apiFetch } from '@/lib/api';
import { useDevices } from '@/lib/settings';
import { formatDateTime, formatRelative } from '@/lib/time';

const ERROR = 'Chưa đăng xuất được. Hãy thử lại.';

/** Các máy đang đăng nhập, máy này đứng đầu. Đăng xuất chính máy này thì dùng nút Đăng xuất như mọi nơi. */
export function DeviceList() {
  const q = useDevices();
  /** Giữ số máy lúc hỏi: danh sách làm mới trước khi hộp đóng hẳn. */
  const [ask, setAsk] = useState({ open: false, others: 0 });
  const items = q.data?.items ?? [];
  const others = items.filter((d) => !d.current).length;

  return (
    <Card as="section" aria-label="Các máy đang đăng nhập" className="flex flex-col gap-2 p-4">
      <LoadState compact q={q} label="Đang tải danh sách máy…" message="Không tải được danh sách máy.">
        <RowSkeleton rows={2} />
      </LoadState>
      <ul className="flex flex-col divide-y divide-line">
        {items.map((d) => (
          <DeviceRow key={d.id} device={d} refresh={q.refetch} />
        ))}
      </ul>
      {others > 0 && (
        <Button variant="outline" onClick={() => setAsk({ open: true, others })} className="sm:self-start">
          Đăng xuất mọi máy khác
        </Button>
      )}
      <ConfirmDialog
        open={ask.open}
        title={`Đăng xuất ${ask.others} máy khác?`}
        confirmLabel="Đăng xuất"
        errorFallback={ERROR}
        onClose={() => setAsk({ ...ask, open: false })}
        onConfirm={async () => {
          await apiFetch('/me/devices/logout-others', { method: 'POST' });
          await q.refetch();
        }}
      >
        <p>Máy này vẫn giữ đăng nhập. Các máy kia sẽ thôi nhận thông báo, đăng nhập lại thì phải bật lại.</p>
      </ConfirmDialog>
      <p className="text-sm text-muted">
        Thấy máy lạ? Đăng xuất máy đó, rồi đổi mật khẩu tài khoản Google hoặc Microsoft bạn dùng để đăng nhập.
      </p>
    </Card>
  );
}

function DeviceRow({ device: d, refresh }: { device: DeviceDto; refresh: () => Promise<unknown> }) {
  const [asking, setAsking] = useState(false);
  const since = `Đăng nhập: ${d.createdAt ? formatDateTime(d.createdAt) : 'Chưa rõ'}`;
  const used = `Dùng gần nhất: ${d.lastSeenAt ? formatRelative(d.lastSeenAt) : 'Chưa rõ'}`;

  async function logout() {
    try {
      await apiFetch(`/me/devices/${d.id}`, { method: 'DELETE' });
    } catch (e) {
      // 404: máy đó đã tự thoát từ trước, đúng điều người dùng muốn.
      if (!(e instanceof ApiError && e.status === 404)) throw e;
    }
    await refresh();
  }

  return (
    <li data-testid="device" className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <MonitorSmartphone size={24} aria-hidden className="shrink-0 text-brand" />
      <div className="min-w-0 flex-1 basis-40">
        <h2 className="font-semibold break-words text-ink">{d.name}</h2>
        {d.current && <p className="font-semibold text-ok">Máy này</p>}
        <p className="text-sm text-muted">{since}</p>
        {!d.current && <p className="text-sm text-muted">{used}</p>}
      </div>
      {!d.current && (
        <>
          <Button variant="quiet" aria-label={`Đăng xuất ${d.name}. ${since}`} onClick={() => setAsking(true)}>
            Đăng xuất
          </Button>
          <ConfirmDialog
            open={asking}
            title={`Đăng xuất ${d.name}?`}
            confirmLabel="Đăng xuất"
            errorFallback={ERROR}
            onClose={() => setAsking(false)}
            onConfirm={logout}
          >
            <p>
              {since}. {used}.
            </p>
            <p>Máy đó sẽ thôi nhận thông báo, đăng nhập lại thì phải bật lại.</p>
          </ConfirmDialog>
        </>
      )}
    </li>
  );
}
