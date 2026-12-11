import { Inject, Injectable } from '@nestjs/common';
import { PAGE_KINDS, PAGE_NAME_MAX, type Page, type PageDto, type PostDto } from '@utt/shared';
import { z } from 'zod';
import { CLOCK, type Clock } from '../common/clock';
import { AppError } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { UsersService } from '../users/users.service';
import { FeedService, type CreatePostInput } from './feed.service';

const pageSchema = z.object({
  name: z
    .string({ error: 'Tên trang không hợp lệ.' })
    .transform((s) => s.normalize('NFC').trim())
    .pipe(z.string().min(1, 'Tên trang không được để trống.').max(PAGE_NAME_MAX, `Tên trang tối đa ${PAGE_NAME_MAX} ký tự.`)),
  kind: z.enum(PAGE_KINDS, { error: 'Loại trang không hợp lệ.' }),
});

const NOT_FOUND = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy trang này.');

/** Trang chính thức (khoa, phòng ban, câu lạc bộ): ADMIN tạo và gán quản trị; chỉ quản trị trang đăng bài và tạo sự kiện. */
@Injectable()
export class PagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly feed: FeedService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private async assertAdmin(userId: string, message: string): Promise<void> {
    const u = await this.users.findById(userId);
    if (!u || u.role !== 'ADMIN') throw new AppError(403, 'FORBIDDEN', message);
  }

  async createPage(actorId: string, input: { name: unknown; kind: unknown }): Promise<PageDto> {
    await this.assertAdmin(actorId, 'Chỉ quản trị viên mới tạo được trang.');
    const r = pageSchema.safeParse(input);
    if (!r.success) throw new AppError(422, 'VALIDATION', r.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ.');
    const row = await this.prisma.page.create({ data: r.data, select: { id: true, name: true, kind: true } });
    return { ...row, isAdmin: false };
  }

  async addPageAdmin(actorId: string, pageId: string, userId: string): Promise<void> {
    await this.assertAdmin(actorId, 'Chỉ quản trị viên mới gán được quản trị trang.');
    await this.requirePage(pageId);
    if (!(await this.users.findById(userId))) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng này.');
    await this.prisma.pageAdmin.upsert({ where: { pageId_userId: { pageId, userId } }, update: {}, create: { pageId, userId } });
  }

  async isPageAdmin(userId: string, pageId: string): Promise<boolean> {
    return (await this.prisma.pageAdmin.count({ where: { pageId, userId } })) > 0;
  }

  async requirePage(pageId: string): Promise<{ id: string; name: string; kind: PageDto['kind'] }> {
    const p = await this.prisma.page.findUnique({ where: { id: pageId }, select: { id: true, name: true, kind: true } });
    if (!p) throw NOT_FOUND();
    return p;
  }

  async getPage(userId: string, pageId: string): Promise<PageDto> {
    const p = await this.requirePage(pageId);
    return { ...p, isAdmin: await this.isPageAdmin(userId, pageId) };
  }

  async listPages(userId: string): Promise<Page<PageDto>> {
    const [rows, mine] = await Promise.all([
      this.prisma.page.findMany({ orderBy: [{ name: 'asc' }, { id: 'asc' }], select: { id: true, name: true, kind: true } }),
      this.prisma.pageAdmin.findMany({ where: { userId }, select: { pageId: true } }),
    ]);
    const adminOf = new Set(mine.map((m) => m.pageId));
    return { items: rows.map((r) => ({ ...r, isAdmin: adminOf.has(r.id) })), nextCursor: null };
  }

  /** Bài của trang xuất hiện ở bảng tin chính, gắn tên trang. */
  async createPagePost(authorId: string, pageId: string, input: Omit<CreatePostInput, 'pageId'>): Promise<PostDto> {
    await this.requirePage(pageId);
    return this.feed.createPost(authorId, { ...input, pageId });
  }

  async listPagePosts(userId: string, pageId: string, q: { cursor?: string; limit?: number }): Promise<Page<PostDto>> {
    await this.requirePage(pageId);
    return this.feed.listFeed(userId, { ...q, pageId });
  }
}
