import { Check } from 'lucide-react';

/**
 * "Đang lưu…", "Đã lưu" cạnh tên ô. Luôn có sẵn, vì vậy trình đọc màn hình mới báo khi chữ đổi; giữ chỗ trước để ô bên
 * dưới không nhảy khi chữ hiện ra.
 */
export function SaveState({ saving, done }: { saving: boolean; done: boolean }) {
  return (
    <span role="status" className="flex min-h-5 min-w-20 items-center gap-1 text-sm text-muted">
      {saving && 'Đang lưu…'}
      {done && (
        <>
          <Check size={16} aria-hidden className="text-ok" />
          Đã lưu
        </>
      )}
    </span>
  );
}
