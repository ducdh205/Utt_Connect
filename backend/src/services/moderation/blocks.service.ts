import { Injectable } from '@nestjs/common';
import type { BlockedUserDto } from '@utt/shared';
import { PrismaService } from '../../config/prisma.service';
import { avatarUrlOf } from '../../models/user.model';
import { invalid, notFound } from '../../utils/errors';
import { NEWEST_FIRST } from '../../utils/pagination';
import { UsersService } from '../users/users.service';

/** Danh sách chặn của từng người. Việc kiểm tra "hai người có chặn nhau không" nằm ở SafetyService. */
@Injectable()
export class BlocksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
  ) {}

  /** `created` là false nếu đã chặn từ trước. */
  async block(blockerId: string, blockedId: string): Promise<{ created: boolean }> {
    if (blockerId === blockedId) throw invalid('Bạn không thể tự chặn mình.');
    if (!(await this.users.findById(blockedId))) throw notFound('Không tìm thấy người dùng này.');
    const added = await this.prisma.block.createMany({ data: [{ blockerId, blockedId }], skipDuplicates: true });
    return { created: added.count > 0 };
  }

  async unblock(blockerId: string, blockedId: string): Promise<void> {
    await this.prisma.block.deleteMany({ where: { blockerId, blockedId } });
  }

  async listBlocked(blockerId: string): Promise<{ items: BlockedUserDto[] }> {
    const rows = await this.prisma.block.findMany({ where: { blockerId }, orderBy: NEWEST_FIRST });
    const users = await this.users.mapByIds(rows.map((r) => r.blockedId));
    return {
      items: rows.map((r) => {
        const user = users.get(r.blockedId);
        return {
          userId: r.blockedId,
          name: user?.name ?? '',
          avatarUrl: user ? avatarUrlOf(user) : null,
          createdAt: r.createdAt.toISOString(),
        };
      }),
    };
  }
}
