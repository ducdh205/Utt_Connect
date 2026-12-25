import Link from 'next/link';

/** Lối tới chỗ bỏ chặn, đặt cạnh câu "Bạn đã chặn người này." */
export function BlockedLink() {
  return (
    <Link href="/settings/blocked" className="inline-flex min-h-11 items-center font-semibold text-info underline">
      Mở Người đã chặn
    </Link>
  );
}
