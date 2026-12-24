/**
 * Chữ cái có dấu nặng là chấm cam. Tiêu đề chứa nó phải có aria-label đủ dấu. `drop`: chấm rơi xuống khi mở trang.
 * Chuyển giữa trang giới thiệu và trang đăng nhập thì chấm ở <h1> bay sang chỗ mới (xem .accent-dot trong globals.css).
 */
export function DottedLetter({ children, drop }: { children: string; drop?: boolean }) {
  return (
    <span className="relative inline-block">
      {children}
      <span
        className={`accent-dot absolute -bottom-[.02em] left-1/2 h-[.16em] w-[.16em] -translate-x-1/2 rounded-full bg-accent ${drop ? 'dot-drop' : ''}`}
      />
    </span>
  );
}
