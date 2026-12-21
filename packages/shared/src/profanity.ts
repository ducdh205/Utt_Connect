import { toSearch } from './search';

/**
 * Bộ lọc từ ngữ thô tục tiếng Việt, dùng chung cho API (chặn khi đăng) và web.
 *
 * Nhiều từ tục khi bỏ dấu trùng với từ thường ("lồn"/"lon", "cặc"/"các", "đéo"/"đeo", "đm"/"DM"),
 * nên phần lớn danh sách so khớp nguyên dấu. Chỉ những dạng không dấu không gây nhầm mới so sau khi bỏ dấu.
 */

/** Từ đơn, so khớp chữ thường giữ nguyên dấu. */
const WORDS = new Set([
  'đm', 'đmm', 'đcm', 'đkm', 'đmcs', 'địt', 'đjt', 'lồn', 'cặc', 'buồi', 'đéo', 'đụ', 'đĩ', 'cứt',
  'l*n', 'l**', 'c*c', 'đ*t', 'đ**',
  // Viết tắt không dấu, không trùng từ thường.
  'dcm', 'dmm', 'dkm', 'dmcs', 'djt', 'vcl', 'vkl', 'clm', 'cmm', 'cmnr',
]);

/** Cụm từ, so khớp chữ thường giữ nguyên dấu. */
const PHRASES: string[][] = [['óc', 'chó'], ['chó', 'đẻ'], ['ngu', 'như', 'chó']];

/** Cụm từ so sau khi bỏ dấu (đã kiểm không trùng cụm thường gặp). */
const ASCII_PHRASES: string[][] = [['dit', 'me'], ['dit', 'con', 'me'], ['djt', 'me']];

/** Tách từ: chữ cái (mọi ngôn ngữ), chữ số và dấu * dùng để che chữ. */
const TOKEN = /[\p{L}\p{N}*]+/gu;

function startsWith(tokens: string[], at: number, phrase: string[]): boolean {
  return phrase.every((w, k) => tokens[at + k] === w);
}

/** Trả về từ hoặc cụm vi phạm đầu tiên (đúng như người dùng đã gõ), hoặc null nếu nội dung sạch. */
export function findProfanity(text: string): string | null {
  const original = text.normalize('NFC').match(TOKEN) ?? [];
  const lower = original.map((t) => t.toLowerCase());
  const ascii = lower.map((t) => toSearch(t));
  for (let i = 0; i < lower.length; i++) {
    if (WORDS.has(lower[i])) return original[i];
    for (const p of PHRASES) if (startsWith(lower, i, p)) return original.slice(i, i + p.length).join(' ');
    for (const p of ASCII_PHRASES) if (startsWith(ascii, i, p)) return original.slice(i, i + p.length).join(' ');
  }
  return null;
}

/** Câu báo lỗi tiếng Việt khi nội dung bị chặn. */
export const profanityMessage = (word: string): string =>
  `Nội dung có từ ngữ không phù hợp ("${word}"). Hãy sửa lại trước khi đăng.`;
