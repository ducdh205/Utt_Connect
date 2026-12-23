/** Tiến độ tải tệp lên; `percent` null là không tải. Trình đọc màn hình chỉ nghe câu, không nghe từng phần trăm. */
export function UploadStatus({ percent }: { percent: number | null }) {
  const sending = percent !== null && percent < 100;
  const text = sending ? 'Đang tải lên…' : 'Đang xử lý…';
  return (
    // Vùng aria-live riêng: trong hộp thoại, vùng chung ở layout gốc bị khóa nên trình đọc không nghe thấy.
    <div aria-live="polite" className={percent === null ? 'sr-only' : 'flex flex-col gap-1 text-sm text-muted'}>
      {percent !== null && (
        <>
          <span className="sr-only">{text}</span>
          <span aria-hidden>
            {text}
            {sending && ` ${percent}%`}
          </span>
          <span aria-hidden className="h-1.5 overflow-hidden rounded-full bg-hover">
            <span
              className="block h-full origin-left bg-brand transition-transform"
              style={{ transform: `scaleX(${percent / 100})` }}
            />
          </span>
        </>
      )}
    </div>
  );
}
