import { Card } from './Card';

/** Danh sách không có gì: nói vì sao trống và việc làm tiếp, nếu có. */
export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <Card className="flex flex-col items-center gap-2 px-6 pt-8 pb-9 text-center">
      <span aria-hidden className="dot-art" />
      <p className="max-w-full text-lg font-bold break-words text-ink">{title}</p>
      {hint && <p className="max-w-[34ch] text-muted">{hint}</p>}
      {action}
    </Card>
  );
}
