import { findProfanity, profanityMessage } from '@utt/shared';
import { invalid } from './errors';

/** Cắt chuỗi dài còn 200 ký tự đầu, thêm dấu … */
export const excerpt = (s: string): string => (s.length > 200 ? `${s.slice(0, 200)}…` : s);

/** Để LIKE hiểu \, %, _ là chữ thường. Toán tử contains của Prisma không tự làm việc này. */
export const escapeLike = (s: string): string => s.replace(/[\\%_]/g, '\\$&');

/** Mẫu LIKE "chứa chuỗi này", khớp nguyên văn. */
export const containsPattern = (s: string): string => `%${escapeLike(s)}%`;

/** Chặn nội dung người dùng có từ ngữ thô tục (422, câu báo lỗi nêu đúng từ để người dùng sửa). Bỏ qua giá trị rỗng. */
export function assertClean(...texts: (string | null | undefined)[]): void {
  for (const text of texts) {
    const word = text ? findProfanity(text) : null;
    if (word) throw invalid(profanityMessage(word));
  }
}
