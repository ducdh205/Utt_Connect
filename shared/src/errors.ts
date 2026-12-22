export const ERROR_CODES = [
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'VALIDATION',
  'FILE_TOO_LARGE',
  'CLIENT_ID_CONFLICT',
  'RATE_LIMITED',
  'RESTRICTED',
  'SERVICE_UNAVAILABLE',
  'INTERNAL',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export type AppErrorStatus = 401 | 403 | 404 | 409 | 422 | 429 | 503;

export interface ErrorBody {
  code: ErrorCode;
  message: string;
}
