const VARIANTS = {
  primary: 'bg-accent text-on-accent',
  outline: 'border border-brand text-brand',
  quiet: 'bg-hover text-ink',
  danger: 'bg-bad text-surface',
};

/** Link trông như nút. Dùng thẻ <a> thường: mở trang mới hẳn, không qua bộ nhớ đệm của router. */
export function ButtonLink({
  variant = 'primary',
  className = '',
  ...rest
}: { variant?: keyof typeof VARIANTS } & React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a
      {...rest}
      className={`inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-center font-bold transition-transform duration-(--t-press) ease-out active:scale-[0.97] ${VARIANTS[variant]} ${className}`}
    />
  );
}

/**
 * Nút có trạng thái chờ. Chữ thường và chữ "Đang…" xếp chồng một ô lưới nên nút không đổi cỡ khi đổi chữ.
 * Truyền `busy` thì mới dựng phần chờ. Lúc bị khóa vẫn giữ tiêu điểm (aria-disabled), chỉ không nhận bấm hay gửi form.
 */
export function Button({
  variant = 'primary',
  busy,
  busyLabel = 'Đang xử lý…',
  disabled,
  onClick,
  className = '',
  children,
  ...rest
}: {
  variant?: keyof typeof VARIANTS;
  busy?: boolean;
  busyLabel?: string;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const off = disabled || busy;
  const face = 'col-start-1 row-start-1 flex items-center justify-center gap-2';
  return (
    <button
      type="button"
      {...rest}
      aria-disabled={off || undefined}
      onClick={off ? (e) => e.preventDefault() : onClick}
      aria-busy={busy || undefined}
      className={`grid min-h-11 place-items-center rounded-lg px-4 font-bold transition-transform duration-(--t-press) ease-out not-aria-disabled:active:scale-[0.97] ${VARIANTS[variant]} ${busy ? '' : 'aria-disabled:opacity-50'} ${className}`}
    >
      <span className={`${face} ${busy ? 'invisible' : ''}`}>{children}</span>
      {busy !== undefined && (
        <span className={`${face} ${busy ? '' : 'invisible'}`}>
          <span
            aria-hidden
            className={`h-5 w-5 shrink-0 rounded-full border-[3px] border-current border-r-transparent ${busy ? 'animate-spin' : ''}`}
          />
          {busyLabel}
        </span>
      )}
    </button>
  );
}
