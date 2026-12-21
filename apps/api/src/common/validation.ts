import type { z } from 'zod';
import { AppError } from './errors';

/** Kiểm tra dữ liệu vào theo schema; sai thì ném 422 kèm thông báo của lỗi đầu tiên. */
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const r = schema.safeParse(input);
  if (!r.success) throw new AppError(422, 'VALIDATION', r.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ.');
  return r.data;
}
