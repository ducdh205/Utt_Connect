import { FontSizePicker } from '@/components/settings/FontSizePicker';
import { ThemePicker } from '@/components/settings/ThemePicker';

export default function AppearancePage() {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted">Hai lựa chọn này chỉ áp dụng cho máy đang dùng, máy khác của bạn không đổi theo.</p>
      <ThemePicker />
      <FontSizePicker />
    </div>
  );
}
