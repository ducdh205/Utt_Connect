/** `fit`: ở thanh trên của điện thoại, chữ phóng to thì chỉ lớn tới mức còn chỗ cho các nút. */
const SIZES = { sm: 'text-xl', lg: 'text-3xl', fit: 'text-[min(1.25rem,7vw)]' };

/** Logo chữ "UTT Connect". Màu lấy từ token brand nên đặt trong `.on-hero` thì tự thành trắng. */
export function WordMark({ size = 'sm' }: { size?: keyof typeof SIZES }) {
  return (
    <span
      className={`inline-flex items-center gap-[.35em] font-extrabold tracking-tight whitespace-nowrap text-brand ${SIZES[size]}`}
    >
      <span className="rounded-[.5em] rounded-bl-[.12em] bg-brand px-[.45em] py-[.12em] text-[.85em] text-on-brand">UTT</span>
      Connect
    </span>
  );
}
