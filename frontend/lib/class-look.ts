const SHAPES = ['rang', 'hoa', 'vuong'] as const;

/** Màu bìa và hình của một lớp, suy từ mã môn và mã lớp nên lúc nào cũng ra cùng một kiểu. */
export function classLook(
  courseCode: string,
  sectionCode: string,
): { cover: 1 | 2 | 3; shape: (typeof SHAPES)[number] } {
  let h = 0;
  for (const ch of `${courseCode}/${sectionCode}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { cover: ((h % 3) + 1) as 1 | 2 | 3, shape: SHAPES[Math.floor(h / 3) % 3] };
}
