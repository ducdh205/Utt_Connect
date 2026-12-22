/** Thẻ phẳng: nền trắng, bo 8px, bóng nhẹ (thay cho viền). */
export function Card({
  as: Tag = 'div',
  className = '',
  children,
  ...rest
}: { as?: 'div' | 'section' | 'article' | 'aside' | 'li' } & React.HTMLAttributes<HTMLElement>) {
  return (
    <Tag className={`rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] ${className}`} {...rest}>
      {children}
    </Tag>
  );
}
