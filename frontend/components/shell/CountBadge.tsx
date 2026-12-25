/** Cho số nằm ở góc một biểu tượng cỡ px: chữ chỉ lớn tới 14px, để "99+" ở cỡ chữ nào cũng không che mất biểu tượng. */
export const ON_ICON = 'absolute h-[18px] min-w-[18px] px-[3px] text-[min(0.75rem,14px)]';

/** Số việc chưa đọc. Nơi dùng phải tự nói số này trong aria-label. */
export function CountBadge({
  n,
  className = 'h-5 min-w-5 px-1 text-xs',
  testId,
}: {
  n: number;
  className?: string;
  testId?: string;
}) {
  if (n <= 0) return null;
  return (
    <span
      data-testid={testId}
      className={`flex items-center justify-center rounded-full bg-accent font-extrabold text-on-accent ${className}`}
    >
      {n > 99 ? '99+' : n}
    </span>
  );
}

export const unreadLabel = (label: string, n: number) => (n > 0 ? `${label}, ${n} chưa đọc` : label);
