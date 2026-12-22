import { Injectable } from '@nestjs/common';
import type { AuditLogDto, Page } from '@utt/shared';
import { PrismaService } from '../../config/prisma.service';
import { type PageOptions, clampLimit, cursorPage, NEWEST_FIRST, olderThanCursor } from '../../utils/pagination';
import { UsersService } from '../users/users.service';

/** Xem nhật ký thao tác quản trị. Ghi nhật ký thì dùng SafetyService.audit. */
@Injectable()
export class AuditLogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
  ) {}

  async listAudit(page: PageOptions = {}): Promise<Page<AuditLogDto>> {
    const limit = clampLimit(page.limit, 30, 100);
    const rows = await this.prisma.auditLog.findMany({
      where: olderThanCursor(page.cursor),
      orderBy: NEWEST_FIRST,
      take: limit + 1,
    });
    const { items, nextCursor } = cursorPage(rows, limit);
    const actors = await this.users.mapByIds(items.map((r) => r.actorId));
    return {
      items: items.map((r) => ({
        id: r.id,
        createdAt: r.createdAt.toISOString(),
        actor: { id: r.actorId, name: actors.get(r.actorId)?.name ?? '' },
        action: r.action,
        targetType: r.targetType,
        targetId: r.targetId,
        meta: r.meta as Record<string, unknown> | null,
      })),
      nextCursor,
    };
  }
}
