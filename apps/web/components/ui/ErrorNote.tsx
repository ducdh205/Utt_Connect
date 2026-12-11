import { TriangleAlert } from 'lucide-react';

/** Thông báo lỗi theo token: chữ ink, biểu tượng và vạch trái màu accent (palette không có màu đỏ). */
export function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-2 border-l-4 border-accent py-1 pl-3 text-ink">
      <TriangleAlert size={20} aria-hidden className="mt-0.5 shrink-0 text-accent" />
      <span>{children}</span>
    </p>
  );
}
