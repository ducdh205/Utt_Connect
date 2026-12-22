import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import type { Role } from '../generated/prisma/client';
import { type SessionUser } from '../services/auth/session.service';
import { type PageOptions } from '../utils/pagination';

export const IS_PUBLIC = 'isPublic';
export const ALLOW_PENDING = 'allowPending';
export const ROLES_KEY = 'roles';

/** Không cần đăng nhập. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Cho phép tài khoản đang chờ duyệt (PENDING). */
export const AllowPending = () => SetMetadata(ALLOW_PENDING, true);
/** Chỉ các vai trò này được gọi. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** Người dùng của phiên hiện tại (AuthGuard gắn vào request). */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): SessionUser =>
    ctx.switchToHttp().getRequest<Request & { user: SessionUser }>().user,
);

/** `?cursor=&limit=` của danh sách phân trang; `limit` không phải số thì dùng mặc định. */
export const PageQuery = createParamDecorator((_data: unknown, ctx: ExecutionContext): PageOptions => {
  const { cursor, limit } = ctx.switchToHttp().getRequest<Request>().query as Record<string, string | undefined>;
  return { cursor: cursor || undefined, limit: limit && Number.isFinite(Number(limit)) ? Number(limit) : undefined };
});
