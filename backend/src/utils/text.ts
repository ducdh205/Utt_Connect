import { findProfanity, profanityMessage } from '@utt/shared';
import { invalid } from './errors';

/** Cắt chuỗi dài còn 200 ký tự đầu, thêm dấu … */
export const excerpt = (s: string): string => (s.length > 200 ? `${s.slice(0, 200)}…` : s);

/** Mẫu LIKE "chứa chuỗi này", khớp nguyên văn (thoát \, %, _). */
export const containsPattern = (s: string): string => `%${s.replace(/[\\%_]/g, '\\$&')}%`;

/** Chặn nội dung người dùng có từ ngữ thô tục (422, câu báo lỗi nêu đúng từ để người dùng sửa). Bỏ qua giá trị rỗng. */
export function assertClean(...texts: (string | null | undefined)[]): void {
  for (const text of texts) {
    const word = text ? findProfanity(text) : null;
    if (word) throw invalid(profanityMessage(word));
  }
}
