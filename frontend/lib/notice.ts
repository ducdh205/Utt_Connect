export interface Message {
  text: string;
  /** Báo việc đã xong, không phải lỗi. */
  done?: boolean;
}
let show: (message: Message) => void = () => undefined;

/** Hiện một câu báo lỗi nổi ở trang đang mở, dùng khi chỗ đáng lẽ báo lỗi đã rời màn hình. */
export const notify = (text: string) => show({ text });

/** Hiện một câu báo đã xong; chỗ vừa bấm biến mất hay chuyển trang thì câu này vẫn còn. */
export const notifyDone = (text: string) => show({ text, done: true });

/** Chỉ components/ui/Notice.tsx gọi. */
export const onNotify = (fn: typeof show) => void (show = fn);
