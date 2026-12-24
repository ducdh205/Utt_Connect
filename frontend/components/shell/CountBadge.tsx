/** Số việc chưa đọc. Nơi dùng phải tự nói số này trong aria-label. */
export function CountBadge({ n, className = '', testId }: { n: number; className?: string; testId?: string }) {
  if (n <= 0) return null;
  return (
    <span
      data-testid={testId}
      className={`flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-xs font-extrabold text-on-accent ${className}`}
    >
      {n > 99 ? '99+' : n}
    </span>
  );
}

export const unreadLabel = (label: string, n: number) => (n > 0 ? `${label}, ${n} chưa đọc` : label);
