/** Chữ cái có dấu nặng là chấm cam. Tiêu đề chứa nó phải có aria-label đủ dấu. */
export function DottedLetter({ children }: { children: string }) {
  return (
    <span className="relative inline-block">
      {children}
      <span className="absolute -bottom-[.02em] left-1/2 h-[.16em] w-[.16em] -translate-x-1/2 rounded-full bg-accent" />
    </span>
  );
}
