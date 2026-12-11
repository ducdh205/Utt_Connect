import { toSearch } from '@utt/shared';
import { EMBEDDING_DIM, type AiChunk, type AiProvider } from './ai-provider';

const N = 3;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Vector 384 chiều từ băm n-gram ký tự (đã bỏ dấu, chữ thường), chuẩn hóa L2. Tất định, không cần mạng. */
export function fakeEmbed(text: string): number[] {
  const t = ` ${toSearch(text)} `;
  const v = new Array<number>(EMBEDDING_DIM).fill(0);
  const counts = new Map<string, number>();
  for (let i = 0; i + N <= t.length; i++) {
    const g = t.slice(i, i + N);
    counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  for (const [g, c] of counts) v[hash(g) % EMBEDDING_DIM] += Math.sqrt(c);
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
