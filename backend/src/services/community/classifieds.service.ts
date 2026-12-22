import { Inject, Injectable } from '@nestjs/common';
import {
  CLASSIFIED_KINDS,
  CLASSIFIED_TITLE_MAX,
  COMMUNITY_BODY_MAX,
  type ClassifiedDto,
  type ConversationDto,
  type Page,
} from '@utt/shared';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import { requireKind, toClassifiedDto, type BoardListInput, type ClassifiedInput } from '../../models/community.model';
import { forbidden, notFound } from '../../utils/errors';
import { clampLimit, cursorPage, NEWEST_FIRST, olderThanCursor } from '../../utils/pagination';
import { assertClean } from '../../utils/text';
import { requireText } from '../../utils/validation';
import { ConversationsService } from '../chat/conversations.service';
import { SafetyService } from '../moderation/safety.service';
import { UsersService } from '../users/users.service';

/** Tin rao vặt. "Xóa" là ẩn mềm: ghi hiddenAt. */
@Injectable()
export class ClassifiedsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly conversations: ConversationsService,
    private readonly safety: SafetyService,
    private readonly users: UsersService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async createClassified(userId: string, input: ClassifiedInput): Promise<ClassifiedDto> {
    await this.safety.assertNotRestricted(userId, 'POST');
    const kind = requireKind(input.kind, CLASSIFIED_KINDS, 'Loại tin rao');
    const title = requireText(input.title, 'Tiêu đề', CLASSIFIED_TITLE_MAX);
    const body = requireText(input.body, 'Nội dung', COMMUNITY_BODY_MAX);
    assertClean(title, body);
    const row = await this.prisma.classified.create({
      data: { authorId: userId, kind, title, body, createdAt: this.clock.now() },
    });
    return toClassifiedDto(row, userId, (await this.users.findById(userId))?.name);
  }

  async listClassifieds(userId: string, q: BoardListInput = {}): Promise<Page<ClassifiedDto>> {
    const limit = clampLimit(q.limit);
    const rows = await this.prisma.classified.findMany({
      where: {
        hiddenAt: null,
        kind: q.kind ? requireKind(q.kind, CLASSIFIED_KINDS, 'Loại tin rao') : undefined,
        authorId: { notIn: await this.safety.blockedWith(userId) },
        ...olderThanCursor(q.cursor),
      },
      orderBy: NEWEST_FIRST,
      take: limit + 1,
    });
    const { items, nextCursor } = cursorPage(rows, limit);
    const authors = await this.users.mapByIds(items.map((c) => c.authorId));
    return { items: items.map((c) => toClassifiedDto(c, userId, authors.get(c.authorId)?.name)), nextCursor };
  }

  async updateClassified(userId: string, id: string, input: Omit<ClassifiedInput, 'kind'>): Promise<ClassifiedDto> {
    const classified = await this.requireVisible(id);
    if (classified.authorId !== userId) throw forbidden('Bạn chỉ sửa được tin rao của mình.');
    await this.safety.assertNotRestricted(userId, 'POST');
    const title = input.title === undefined ? undefined : requireText(input.title, 'Tiêu đề', CLASSIFIED_TITLE_MAX);
    const body = input.body === undefined ? undefined : requireText(input.body, 'Nội dung', COMMUNITY_BODY_MAX);
    assertClean(title, body);
    const row = await this.prisma.classified.update({ where: { id }, data: { title, body } });
    return toClassifiedDto(row, userId, (await this.users.findById(userId))?.name);
  }

  async deleteClassified(actorId: string, id: string): Promise<void> {
    const classified = await this.requireVisible(id);
    const byStaff = await this.users.actsAsStaff(actorId, classified.authorId, 'Bạn chỉ xóa được tin rao của mình.');
    await this.prisma.classified.updateMany({ where: { id, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
    if (byStaff) await this.safety.audit(actorId, 'classified.hide', 'Classified', id, { via: 'delete' });
  }

  async contactClassified(userId: string, id: string): Promise<ConversationDto> {
    return this.conversations.contactAuthor(userId, (await this.requireVisible(id)).authorId);
  }

  private async requireVisible(id: string) {
    const classified = await this.prisma.classified.findFirst({ where: { id, hiddenAt: null } });
    if (!classified) throw notFound('Không tìm thấy tin rao này.');
    return classified;
  }
}
