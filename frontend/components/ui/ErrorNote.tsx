import { TriangleAlert } from 'lucide-react';

/** Thông báo lỗi nhỏ: chữ thường, biểu tượng và vạch trái màu lỗi. */
export function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-2 border-l-4 border-bad py-1 pl-3 text-ink">
      <TriangleAlert size={20} aria-hidden className="mt-0.5 shrink-0 text-bad" />
      <span>{children}</span>
    </p>
  );
}
