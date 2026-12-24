import type { UseInfiniteQueryResult } from '@tanstack/react-query';
import { Button } from './Button';
import { LoadError } from './LoadError';

/** Cuối danh sách tải từng trang: nút "Xem thêm", hỏng thì đổi thành lỗi kèm "Thử lại". */
export function MoreButton({ q, message }: { q: UseInfiniteQueryResult; message: string }) {
  if (q.isFetchNextPageError)
    return (
      <LoadError compact message={message} onRetry={() => void q.fetchNextPage()} retrying={q.isFetchingNextPage} />
    );
  if (!q.hasNextPage) return null;
  return (
    <Button
      variant="outline"
      busy={q.isFetchingNextPage}
      busyLabel="Đang tải thêm…"
      onClick={() => void q.fetchNextPage()}
    >
      Xem thêm
    </Button>
  );
}
