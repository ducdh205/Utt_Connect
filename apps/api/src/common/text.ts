import { findProfanity, profanityMessage } from '@utt/shared';
import { AppError } from './errors';

/** Cắt chuỗi dài còn 200 ký tự đầu, thêm dấu … */
export const excerpt = (s: string): string => (s.length > 200 ? `${s.slice(0, 200)}…` : s);

/** Chặn nội dung người dùng có từ ngữ thô tục (422, câu báo lỗi nêu đúng từ để người dùng sửa). Bỏ qua giá trị rỗng. */
export function assertClean(...texts: (string | null | undefined)[]): void {
  for (const t of texts) {
    const word = t ? findProfanity(t) : null;
    if (word) throw new AppError(422, 'VALIDATION', profanityMessage(word));
  }
}
