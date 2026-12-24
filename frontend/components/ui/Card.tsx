/** Thẻ phẳng: nền thẻ, bo 16px, không viền, không bóng (bóng chỉ dành cho lớp nổi). */
export function Card({
  as: Tag = 'div',
  className = '',
  children,
  ...rest
}: { as?: 'div' | 'section' | 'article' | 'aside' | 'li' } & React.HTMLAttributes<HTMLElement>) {
  return (
    <Tag className={`rounded-2xl bg-surface ${className}`} {...rest}>
      {children}
    </Tag>
  );
}
