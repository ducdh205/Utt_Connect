/** Chữ cái có dấu nặng là chấm cam. Tiêu đề chứa nó phải có aria-label đủ dấu. `drop`: chấm rơi xuống khi mở trang. */
export function DottedLetter({ children, drop }: { children: string; drop?: boolean }) {
  return (
    <span className="relative inline-block">
      {children}
      <span
        className={`absolute -bottom-[.02em] left-1/2 h-[.16em] w-[.16em] -translate-x-1/2 rounded-full bg-accent ${drop ? 'dot-drop' : ''}`}
      />
    </span>
  );
}
