import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'isPublic';
/** Bỏ qua AuthGuard toàn cục. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
