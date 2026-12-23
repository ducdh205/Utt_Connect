/** Logo chữ "UTT Connect". Màu lấy từ token brand nên đặt trong `.on-hero` thì tự thành trắng. */
export function WordMark({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  return (
    <span
      className={`inline-flex items-center gap-[.35em] font-extrabold tracking-tight whitespace-nowrap text-brand ${size === 'lg' ? 'text-3xl' : 'text-xl'}`}
    >
      <span className="rounded-[.5em] rounded-bl-[.12em] bg-brand px-[.45em] py-[.12em] text-[.85em] text-on-brand">UTT</span>
      Connect
    </span>
  );
}
