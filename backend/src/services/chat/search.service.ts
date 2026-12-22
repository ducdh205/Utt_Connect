import { Injectable } from '@nestjs/common';
import { toSearch, type MessageDto, type Page, type PersonDto } from '@utt/shared';
import { PrismaService } from '../../config/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import { clampLimit, paginate, type PageOptions } from '../../utils/pagination';
import { containsPattern } from '../../utils/text';
import { ClassesService } from '../classes/classes.service';
import { ProfilesService } from '../users/profiles.service';
import { MessagesService } from './messages.service';

@Injectable()
export class SearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfilesService,
    private readonly classes: ClassesService,
    private readonly chat: MessagesService,
  ) {}

  async people(userId: string, q: string): Promise<Page<PersonDto>> {
    const term = q.trim();
    if (!toSearch(term)) return { items: [], nextCursor: null };
    const includeIds = await this.classes.listUserIdsBySectionCode(term);
    return { items: await this.profiles.searchPeople(term, { excludeUserId: userId, includeIds }), nextCursor: null };
  }

  /** Chỉ trong hội thoại mình đang là thành viên (chưa leftAt). Không dấu, không phân biệt hoa thường. */
  async messages(userId: string, q: string, opts: PageOptions = {}): Promise<Page<MessageDto>> {
    const needle = toSearch(q);
    if (!needle) return { items: [], nextCursor: null };
    const limit = clampLimit(opts.limit, 30, 100);
    const pattern = containsPattern(needle);
    const cursor = opts.cursor
      ? Prisma.sql`AND (m."createdAt", m."id") < (SELECT c."createdAt", c."id" FROM "Message" c WHERE c."id" = ${opts.cursor})`
      : Prisma.empty;
    const rows = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT m."id"
      FROM "Message" m
      JOIN "ConversationMember" cm
        ON cm."conversationId" = m."conversationId" AND cm."userId" = ${userId} AND cm."leftAt" IS NULL
      WHERE m."hiddenAt" IS NULL
        AND replace(unaccent(lower(m."body")), 'đ', 'd') LIKE ${pattern}
        ${cursor}
      ORDER BY m."createdAt" DESC, m."id" DESC
      LIMIT ${limit + 1}`);
    const page = paginate(rows, limit, (r) => r.id);
    return { items: await this.chat.getMessagesByIds(page.items.map((r) => r.id)), nextCursor: page.nextCursor };
  }
}
