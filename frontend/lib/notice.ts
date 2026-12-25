let show: (text: string) => void = () => undefined;

/** Hiện một câu báo nổi ở trang đang mở, dùng khi chỗ đáng lẽ báo lỗi đã rời màn hình. */
export const notify = (text: string) => show(text);

/** Chỉ components/ui/Notice.tsx gọi. */
export const onNotify = (fn: typeof show) => void (show = fn);
