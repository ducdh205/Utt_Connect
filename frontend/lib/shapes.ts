/** Đường viền hình cánh hoa trong khung 100x100. */
export function petalPath(petals: number, depth: number): string {
  const points = Array.from({ length: 96 }, (_, i) => {
    const t = (i / 96) * Math.PI * 2;
    const r = (50 / (1 + depth)) * (1 + depth * Math.cos(petals * t));
    return `${(50 + r * Math.cos(t)).toFixed(1)} ${(50 + r * Math.sin(t)).toFixed(1)}`;
  });
  return `M${points.join('L')}Z`;
}
