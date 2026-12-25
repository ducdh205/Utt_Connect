import { ApiError } from '@/lib/api';
import { Card } from './Card';
import { ErrorNote } from './ErrorNote';
import { LoadError } from './LoadError';
import { Loading } from './Loading';

interface Load {
  data: unknown;
  error: Error | null;
  isFetching: boolean;
  errorUpdateCount: number;
  refetch: () => unknown;
}

/** Chưa có gì để xem và lần tải gần nhất đã hỏng. Bấm thử lại thì `error` bị xóa ngay nên phải đếm số lần hỏng. */
export const loadFailed = (q: Load) => q.data === undefined && q.errorUpdateCount > 0;

/** Không còn hoặc không được xem: thử lại cũng vô ích. */
export const isDenied = (e: unknown) => e instanceof ApiError && (e.status === 403 || e.status === 404);

/** Không được xem hoặc không còn: nói lý do và đưa đường quay về. */
export function Denied({ reason, back }: { reason: string; back?: React.ReactNode }) {
  return (
    <Card className="flex flex-col items-start gap-2 p-4">
      <ErrorNote>{reason}</ErrorNote>
      {back}
    </Card>
  );
}

/**
 * Trạng thái của một lần tải, đặt ngay trên nội dung: chưa có dữ liệu thì khung chờ (`children`) hoặc lỗi kèm "Thử lại";
 * đã có dữ liệu mà làm mới hỏng thì chỉ báo nhỏ, nội dung cũ giữ nguyên. Không còn hoặc không được xem (403, 404) thì
 * nói lý do của máy chủ và đưa `back`, vì thử lại cũng vô ích; nơi gọi tự ẩn nội dung cũ.
 */
export function LoadState({
  q,
  label,
  message,
  back,
  compact,
  children,
}: {
  q: Load;
  label: string;
  message: string;
  back?: React.ReactNode;
  /** Lỗi hiện gọn trong một hàng, dùng bên trong thẻ khác. */
  compact?: boolean;
  children?: React.ReactNode;
}) {
  if (q.error && isDenied(q.error)) return <Denied reason={q.error.message} back={back} />;
  if (q.data !== undefined)
    return q.error && <ErrorNote>Không cập nhật được. Bạn đang xem nội dung đã tải trước đó.</ErrorNote>;
  if (loadFailed(q))
    return (
      <LoadError compact={compact} message={message} onRetry={() => void q.refetch()} retrying={q.isFetching} />
    );
  return children && <Loading label={label}>{children}</Loading>;
}
