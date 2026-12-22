import { toSearch } from '@utt/shared';
import { EMBEDDING_DIM, type AiAnswer, type AiChunk, type AiProvider } from './ai-provider';

const N = 3;
/** Số đoạn trích tối đa trong một câu trả lời. */
const MAX_EXCERPTS = 3;
/** Độ dài tối đa của một đoạn trích (ký tự), cắt ở ranh giới từ. */
const EXCERPT_MAX = 400;
/** Tỉ lệ cụm hai từ của câu hỏi phải có trong đoạn để coi là liên quan. */
const MIN_BIGRAM_RATIO = 0.25;

/** Hư từ thường gặp (đã bỏ dấu): cụm hai từ chỉ gồm hư từ không mang nội dung. */
const STOPWORDS = new Set(
  'a ai ba ban bao cac cai can cho chua co cua da dang de den di duoc gi hay hoi khi khong la lam luc ma minh mot nao nay neu nhieu nhu nhung o ra roi sao se tai the thi toi trong tu va vay ve voi vi xin cung'.split(
    ' ',
  ),
);

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Vector 384 chiều từ băm n-gram ký tự (đã bỏ dấu, chữ thường), chuẩn hóa L2. Tất định, không cần mạng. */
function fakeEmbed(text: string): number[] {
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

const tokens = (s: string): string[] =>
  toSearch(s)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/** Cụm hai từ liền nhau, bỏ cụm chỉ gồm hư từ. Câu hỏi một từ thì dùng chính các từ có nội dung. */
function terms(words: string[]): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i + 1 < words.length; i++) {
    if (STOPWORDS.has(words[i]) && STOPWORDS.has(words[i + 1])) continue;
    out.add(`${words[i]} ${words[i + 1]}`);
  }
  if (out.size === 0) for (const w of words) if (!STOPWORDS.has(w)) out.add(w);
  return out;
}

/** Đoạn có đủ cụm từ của câu hỏi không. Embedding giả chỉ so ký tự nên cần lọc thêm theo từ để từ chối câu ngoài phạm vi. */
function isRelevant(question: Set<string>, text: string): boolean {
  if (question.size === 0) return false;
  const words = tokens(text);
  const have = new Set<string>(words);
  for (let i = 0; i + 1 < words.length; i++) have.add(`${words[i]} ${words[i + 1]}`);
  let hit = 0;
  for (const t of question) if (have.has(t)) hit++;
  return hit >= Math.max(1, Math.ceil(question.size * MIN_BIGRAM_RATIO));
}

/** Bỏ tiêu đề lặp ở đầu đoạn, gộp khoảng trắng, cắt ở ranh giới từ. */
function excerptOf(title: string, raw: string): string {
  let text = raw.replace(/\s+/g, ' ').trim();
  const t = title.trim();
  if (t && text.toLowerCase().startsWith(t.toLowerCase())) text = text.slice(t.length).replace(/^[\s:.\-–—]+/, '');
  if (text.length <= EXCERPT_MAX) return text;
  const cut = text.slice(0, EXCERPT_MAX);
  const space = cut.lastIndexOf(' ');
  return `${(space > EXCERPT_MAX / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:]+$/, '')}…`;
}

/** Nhà cung cấp mặc định cho bản demo: không gọi mạng, câu trả lời là phần trích từ các đoạn thật sự liên quan. */
export class FakeAiProvider implements AiProvider {
  async embed(texts: string[]): Promise<number[][]> {
    return texts.map(fakeEmbed);
  }

  async answer(question: string, chunks: AiChunk[]): Promise<AiAnswer> {
    const q = terms(tokens(question));
    // Bản sao của cùng tài liệu (sinh viên tải lại) cho đoạn y hệt: chỉ dùng đoạn đầu tiên, tức đoạn giống nhất.
    const seen = new Set<string>();
    const used: number[] = [];
    chunks.forEach((c, i) => {
      if (used.length >= MAX_EXCERPTS || !isRelevant(q, c.text)) return;
      const key = tokens(c.text).join(' ');
      if (seen.has(key)) return;
      seen.add(key);
      used.push(i);
    });
    const lines = used.map((i) => `- ${chunks[i].title}: ${excerptOf(chunks[i].title, chunks[i].text)}`);
    return { text: `Theo tài liệu môn học:\n${lines.join('\n')}`, used };
  }
}
