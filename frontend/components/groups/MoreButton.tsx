/** Nút tải thêm của các danh sách phân trang. */
export function MoreButton({
  query,
}: {
  query: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown };
}) {
  if (!query.hasNextPage) return null;
  return (
    <button
      type="button"
      disabled={query.isFetchingNextPage}
      onClick={() => void query.fetchNextPage()}
      className="min-h-11 w-full rounded-lg bg-hover px-4 font-semibold text-ink disabled:opacity-50"
    >
      Xem thêm
    </button>
  );
}
