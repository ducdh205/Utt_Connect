import { SetMetadata } from '@nestjs/common';

export const ALLOW_PENDING = 'allowPending';
/** Cho phép người dùng PENDING gọi (chỉ /api/me và /api/auth/logout). */
export const AllowPending = () => SetMetadata(ALLOW_PENDING, true);
