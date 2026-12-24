import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../config/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import { communityInclude, type CommunityRow } from '../../models/community.model';
import { forbidden, notFound } from '../../utils/errors';
import { SafetyService } from '../moderation/safety.service';

const POST_NOT_FOUND = 'Không tìm thấy bài đăng này.';

/** Nơi duy nhất trả lời "ai xem được bài Cộng đồng này". Mọi khối khác hỏi ở đây, không tự viết điều kiện. */
@Injectable()
export class CommunityAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly safety: SafetyService,
  ) {}

  /** Bài chưa bị ẩn và tác giả không chặn nhau với người xem, dù người xem là kiểm duyệt viên. */
  async visibleTo(viewerId: string): Promise<Prisma.CommunityPostWhereInput> {
    return { hiddenAt: null, authorId: { notIn: await this.safety.blockedWith(viewerId) } };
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

  /** Khóa dòng của bài tới hết giao dịch rồi đọc lại; bài vừa bị xóa hay ẩn thì 404. Gọi sau `requireOwn`. */
  async lock(tx: Prisma.TransactionClient, id: string): Promise<CommunityRow> {
    await tx.$executeRaw`SELECT 1 FROM "CommunityPost" WHERE "id" = ${id} FOR UPDATE`;
    const post = await tx.communityPost.findFirst({ where: { id, hiddenAt: null }, include: communityInclude });
    if (!post) throw notFound(POST_NOT_FOUND);
    return post;
  }
}
