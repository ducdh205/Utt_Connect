import { Card } from './Card';

/** Một mảng xám của khung chờ. Khung bao có lớp `sheen` thì vệt sáng chạy qua cả khung. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <span aria-hidden className={`block rounded bg-sk ${className}`} />;
}

function PersonLines() {
  return (
    <div className="flex items-center gap-3">
      <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
      <div className="flex flex-1 flex-col gap-2">
        <Skeleton className="h-3.5 w-2/5" />
        <Skeleton className="h-3 w-1/4" />
      </div>
    </div>
  );
}

/** Vài dòng chữ. */
export function TextSkeleton({ lines }: { lines: number }) {
  return (
    <div aria-hidden className="sheen flex flex-col gap-2.5">
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={`h-3.5 ${i === lines - 1 ? 'w-3/5' : 'w-full'}`} />
      ))}
    </div>
  );
}

/** Khung chờ của một thẻ bài viết. */
export function PostSkeleton() {
  return (
    <Card className="sheen flex flex-col gap-3 p-4" aria-hidden>
      <PersonLines />
      <Skeleton className="mt-1 h-3.5 w-full" />
      <Skeleton className="h-3.5 w-11/12" />
      <Skeleton className="h-3.5 w-3/5" />
      <Skeleton className="h-40 w-full rounded-lg" />
    </Card>
  );
}

/** Khung chờ của một thẻ có bìa (lớp, nhóm, tin bán). */
export function CardSkeleton() {
  return (
    <Card className="sheen flex flex-col gap-3 overflow-hidden pb-4" aria-hidden>
      <div className="h-28 bg-hover" />
      <Skeleton className="mx-4 h-3.5 w-3/5" />
      <Skeleton className="mx-4 h-3 w-2/5" />
    </Card>
  );
}

/** Khung chờ cho một danh sách hàng (hội thoại, thông báo). */
export function RowSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <ul aria-hidden className="sheen flex flex-col gap-1 p-2">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="p-2">
          <PersonLines />
        </li>
      ))}
    </ul>
  );
}

/** Khung chờ của khung chat: bong bóng hai bên. */
export function BubbleSkeleton() {
  return (
    <div aria-hidden className="sheen flex flex-col gap-3 p-3">
      {['w-1/2', 'w-3/5 self-end', 'w-2/5 self-end', 'w-3/5', 'w-1/2 self-end'].map((c, i) => (
        <Skeleton key={i} className={`h-11 rounded-[20px] ${c}`} />
      ))}
    </div>
  );
}
