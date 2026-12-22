/** Cắt văn bản thành các đoạn `size` ký tự, mỗi đoạn gối `overlap` ký tự với đoạn trước. */
export function chunk(text: string, size = 800, overlap = 100): string[] {
  const t = text.replace(/\s+/g, ' ').trim();
  if (!t) return [];
  const step = Math.max(1, size - overlap);
  const out: string[] = [];
  for (let start = 0; ; start += step) {
    out.push(t.slice(start, start + size));
    if (start + size >= t.length) break;
  }
  return out;
}
