import Link from 'next/link';
import { EmptyState } from '@/components/ui/EmptyState';

/**
 * Địa chỉ lạ trong Cài đặt. Không gọi notFound(): Next dựng lại cả thẻ <html> ở trình duyệt, làm mất giao diện tối và
 * cỡ chữ mà BOOT_SCRIPT vừa đặt.
 */
export default function UnknownSettingsPage() {
  return (
    <EmptyState
      title="Không có mục này"
      hint="Địa chỉ có thể bị gõ sai, hoặc mục đã được gỡ."
      action={
        <Link href="/settings" className="mt-2 flex min-h-11 items-center font-semibold text-brand underline">
          Về Cài đặt
        </Link>
      }
    />
  );
}
