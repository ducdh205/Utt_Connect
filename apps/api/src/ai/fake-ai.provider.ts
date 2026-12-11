import { toSearch } from '@utt/shared';
import { EMBEDDING_DIM, type AiChunk, type AiProvider } from './ai-provider';

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Tách từ: bỏ dấu, chữ thường (toSearch), rồi cắt ở mọi ký tự không phải chữ hoặc số. */
export function fakeTokens(text: string): string[] {
  return toSearch(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/**
 * Vector 384 chiều từ băm theo từ (bỏ dấu, chữ thường), chuẩn hóa L2. Tất định, không cần mạng.
 * Băm theo từ thay vì n-gram ký tự: câu lạc đề chỉ trùng vài từ chung nên độ giống thấp, tách được khỏi câu đúng chủ đề.
 * Mỗi từ cộng căn bậc hai số lần xuất hiện vào một ô; dấu +/- lấy từ một phần khác của mã băm (signed hashing),
 * nên hai từ khác nhau rơi trùng ô thì triệt tiêu nhau thay vì làm hai câu không liên quan giống nhau giả.
 */
export function fakeEmbed(text: string): number[] {
  const v = new Array<number>(EMBEDDING_DIM).fill(0);
  const counts = new Map<string, number>();
  for (const w of fakeTokens(text)) counts.set(w, (counts.get(w) ?? 0) + 1);
  for (const [w, c] of counts) {
    const h = hash(w);
    const sign = Math.floor(h / EMBEDDING_DIM) & 1 ? -1 : 1;
    v[h % EMBEDDING_DIM] += sign * Math.sqrt(c);
  }
  const norm = Math.hypot(...v);
  return norm === 0 ? v : v.map((x) => x / norm);
}

/** Nhà cung cấp mặc định cho bản demo: không gọi mạng, câu trả lời là phần trích từ tài liệu. */
export class FakeAiProvider implements AiProvider {
  async embed(texts: string[]): Promise<number[][]> {
    return texts.map(fakeEmbed);
  }

  async answer(_question: string, chunks: AiChunk[]): Promise<string> {
    const lines = chunks.slice(0, 3).map((c) => {
      const text = c.text.replace(/\s+/g, ' ').trim();
      return `- ${c.title}: ${text.length > 240 ? `${text.slice(0, 240)}...` : text}`;
    });
    return `Theo tài liệu môn học:\n${lines.join('\n')}`;
  }
}
