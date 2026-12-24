export const ANNOUNCER_ID = 'announcer';

/** Báo một câu cho trình đọc màn hình qua vùng chung ở layout gốc; chuỗi rỗng thì xóa câu cũ. */
export function announce(text: string) {
  const el = document.getElementById(ANNOUNCER_ID);
  if (el) el.textContent = text;
}
