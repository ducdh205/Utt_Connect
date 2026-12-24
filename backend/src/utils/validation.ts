import { ParseUUIDPipe } from '@nestjs/common';
import { toSearch } from '@utt/shared';
import { z } from 'zod';
import { invalid, notFound } from './errors';

/** Kiểm tra dữ liệu vào theo schema; sai thì ném 422 kèm thông báo của lỗi đầu tiên. */
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const r = schema.safeParse(input);
  if (!r.success) throw invalid(r.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ.');
  return r.data;
}

/** Tham số đường dẫn phải là UUID; sai thì coi như không tìm thấy (404). */
export const uuidParam = (message = 'Không tìm thấy nội dung yêu cầu.') =>
  new ParseUUIDPipe({ exceptionFactory: () => notFound(message) });

/** Schema chuỗi bắt buộc: chuẩn hóa NFC, cắt khoảng trắng hai đầu rồi mới kiểm độ dài. */
export const trimmedText = (messages: { invalid: string; empty: string; tooLong: string }, max: number) =>
  z
    .string({ error: messages.invalid })
    .transform((s) => s.normalize('NFC').trim())
    .pipe(z.string().min(1, messages.empty).max(max, messages.tooLong));

/** Postgres không lưu, không so được chuỗi có ký tự này. */
export const isStorable = (text: string) => !text.includes('\u0000');

/** Khoảng trắng và ký tự không hiện ra màn hình. \u2800 là ô chữ nổi trống. Để ghép vào `[...]` của biểu thức. */
export const INVISIBLE = String.raw`\s\p{Cc}\p{Cf}\p{DI}\u2800`;
const ONLY_INVISIBLE = new RegExp(`^[${INVISIBLE}]*$`, 'u');

/** Không có gì để đọc, kể cả khi chỉ toàn ký tự vô hình. Có \u0000 thì không tính là trống, để báo là ký tự sai. */
export const isBlank = (value: unknown) =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && isStorable(value) && ONLY_INVISIBLE.test(value));

/** Chuỗi bắt buộc của trường `label`, đã chuẩn hóa. */
export function requireText(value: unknown, label: string, max: number): string {
  const text = typeof value === 'string' ? value.normalize('NFC').trim() : '';
  if (isBlank(text)) throw invalid(`${label} không được để trống.`);
  if (text.length > max) throw invalid(`${label} tối đa ${max} ký tự.`);
  if (!isStorable(text)) throw invalid(`${label} có ký tự không hợp lệ.`);
  return text;
}

const SEARCH_MAX = 100;

/** Chữ tìm người dùng gõ, đã bỏ dấu; để trống thì chuỗi rỗng. */
export const parseSearch = (value: unknown): string =>
  isBlank(value) ? '' : toSearch(requireText(value, 'Từ tìm kiếm', SEARCH_MAX));
