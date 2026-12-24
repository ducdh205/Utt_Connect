import { Injectable } from '@nestjs/common';
import { isStaff } from '@utt/shared';
import { PrismaService } from '../../config/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import { communityInclude, type CommunityRow } from '../../models/community.model';
import { forbidden, notFound } from '../../utils/errors';
import { SafetyService } from '../moderation/safety.service';
import { UsersService } from '../users/users.service';

const POST_NOT_FOUND = 'Không tìm thấy bài đăng này.';

/** Nơi duy nhất trả lời "ai xem được bài Cộng đồng này". Mọi khối khác hỏi ở đây, không tự viết điều kiện. */
@Injectable()
export class CommunityAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly safety: SafetyService,
    private readonly users: UsersService,
  ) {}

  /**
   * Bài chưa bị ẩn, tác giả không bị khóa tài khoản và không chặn nhau với người xem, dù người xem là kiểm duyệt viên.
   * Chỉ dùng để đọc. Lệnh ghi thì xét cột của chính bài, để Postgres chắc chắn kiểm lại sau khi đợi khóa dòng.
   */
  async visibleTo(viewerId: string): Promise<Prisma.CommunityPostWhereInput> {
    return {
      hiddenAt: null,
      authorId: { notIn: await this.safety.blockedWith(viewerId) },
      author: { status: { not: 'LOCKED' } },
    };
  }

  /** Bài còn nằm trong danh sách chung: xem được và chưa xong. Bài đã xong thì chỉ còn mở bằng link. */
  async listedFor(viewerId: string): Promise<Prisma.CommunityPostWhereInput> {
    return { ...(await this.visibleTo(viewerId)), doneAt: null };
  }

  async find(viewerId: string, id: string): Promise<CommunityRow | null> {
    return this.prisma.communityPost.findFirst({
      where: { id, ...(await this.visibleTo(viewerId)) },
      include: communityInclude,
    });
  }

  async requireVisible(viewerId: string, id: string): Promise<CommunityRow> {
    const post = await this.find(viewerId, id);
    if (!post) throw notFound(POST_NOT_FOUND);
    return post;
  }

  async requireOwn(userId: string, id: string): Promise<CommunityRow> {
    const post = await this.requireVisible(userId, id);
    if (post.authorId !== userId) throw forbidden('Chỉ người đăng mới làm được việc này với bài.');
    return post;
  }

  /**
   * Ai xem được bài thì xem được ảnh. Thêm kiểm duyệt viên khi bài từng bị báo cáo, kể cả lúc bài đang ẩn, chặn nhau hay
   * tác giả bị khóa, để xét được ảnh ở trang Kiểm duyệt.
   */
  async canSeePhoto(viewerId: string, postId: string): Promise<boolean> {
    if (await this.find(viewerId, postId)) return true;
    if (!isStaff((await this.users.findById(viewerId))?.role)) return false;
    const where = { targetId: postId, targetType: { in: ['STUDY_POST' as const, 'CLASSIFIED' as const] } };
    return (await this.prisma.report.count({ where })) > 0;
  }

  /** Khóa dòng của bài tới hết giao dịch rồi đọc lại; bài vừa bị xóa hay ẩn thì 404. Gọi sau `requireOwn`. */
  async lock(tx: Prisma.TransactionClient, id: string) {
    await tx.$executeRaw`SELECT 1 FROM "CommunityPost" WHERE "id" = ${id} FOR UPDATE`;
    const post = await tx.communityPost.findFirst({
      where: { id, hiddenAt: null },
      // Chỉ một quan hệ: Prisma đọc nhiều quan hệ song song, trong giao dịch thì chỉ có một kết nối.
      include: { photos: communityInclude.photos },
    });
    if (!post) throw notFound(POST_NOT_FOUND);
    return post;
  }
}
