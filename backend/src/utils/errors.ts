import type { AppErrorStatus, ErrorCode } from '@utt/shared';

/** Lỗi nghiệp vụ: trả nguyên `status`, `code` và `message` (tiếng Việt) cho client. */
export class AppError extends Error {
  constructor(
    public readonly status: AppErrorStatus,
    public readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export const forbidden = (message: string) => new AppError(403, 'FORBIDDEN', message);
export const notFound = (message: string) => new AppError(404, 'NOT_FOUND', message);
export const conflict = (message: string) => new AppError(409, 'CONFLICT', message);
export const invalid = (message: string) => new AppError(422, 'VALIDATION', message);

/** Nội dung lỗi để ghi log. */
export const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));
export const errorStack = (e: unknown): string => (e instanceof Error ? (e.stack ?? e.message) : String(e));
