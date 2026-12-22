import { invalid } from './errors';

/** Số nguyên từ 1 đến 5 (sao đánh giá, độ khó môn học). */
export function requireScore(value: unknown, message: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 5) throw invalid(message);
  return value;
}

/** Điểm trung bình làm tròn một chữ số thập phân. */
export const roundStars = (average: number): number => Math.round(average * 10) / 10;
