import { Injectable } from '@nestjs/common';
import type { Page, PageDto, PostDto } from '@utt/shared';
import { PrismaService } from '../../config/prisma.service';
import { pageSchema, type CreatePostInput } from '../../models/feed.model';
import { forbidden, notFound } from '../../utils/errors';
import { type PageOptions } from '../../utils/pagination';
import { parseInput } from '../../utils/validation';
import { UsersService } from '../users/users.service';
import { PostsService } from './posts.service';

const PAGE_SELECT = { id: true, name: true, kind: true } as const;

/** Trang chính thức (khoa, phòng ban, câu lạc bộ): ADMIN tạo và gán quản trị; chỉ quản trị trang đăng bài và tạo sự kiện. */
@Injectable()
export class PagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly posts: PostsService,
  ) {}

  private async assertAdmin(userId: string, message: string): Promise<void> {
    if ((await this.users.findById(userId))?.role !== 'ADMIN') throw forbidden(message);
  }

  async createPage(actorId: string, input: { name: unknown; kind: unknown }): Promise<PageDto> {
    await this.assertAdmin(actorId, 'Chỉ quản trị viên mới tạo được trang.');
    const data = parseInput(pageSchema, input);
    const row = await this.prisma.page.create({ data, select: PAGE_SELECT });
    return { ...row, isAdmin: false };
  }

  async addPageAdmin(actorId: string, pageId: string, userId: string): Promise<void> {
    await this.assertAdmin(actorId, 'Chỉ quản trị viên mới gán được quản trị trang.');
    await this.requirePage(pageId);
    if (!(await this.users.findById(userId))) throw notFound('Không tìm thấy người dùng này.');
    await this.prisma.pageAdmin.upsert({
      where: { pageId_userId: { pageId, userId } },
      update: {},
      create: { pageId, userId },
    });
  }

  async isPageAdmin(userId: string, pageId: string): Promise<boolean> {
    return (await this.prisma.pageAdmin.count({ where: { pageId, userId } })) > 0;
  }

  async requirePage(pageId: string) {
    const p = await this.prisma.page.findUnique({ where: { id: pageId }, select: PAGE_SELECT });
    if (!p) throw notFound('Không tìm thấy trang này.');
    return p;
  }

  async getPage(userId: string, pageId: string): Promise<PageDto> {
    const p = await this.requirePage(pageId);
    return { ...p, isAdmin: await this.isPageAdmin(userId, pageId) };
  }

  async listPages(userId: string): Promise<Page<PageDto>> {
    const [rows, mine] = await Promise.all([
      this.prisma.page.findMany({ orderBy: [{ name: 'asc' }, { id: 'asc' }], select: PAGE_SELECT }),
      this.prisma.pageAdmin.findMany({ where: { userId }, select: { pageId: true } }),
    ]);
    const adminOf = new Set(mine.map((m) => m.pageId));
    return { items: rows.map((r) => ({ ...r, isAdmin: adminOf.has(r.id) })), nextCursor: null };
  }

  /** Bài của trang xuất hiện ở bảng tin chính, gắn tên trang. */
  async createPagePost(authorId: string, pageId: string, input: Omit<CreatePostInput, 'pageId'>): Promise<PostDto> {
    await this.requirePage(pageId);
    return this.posts.createPost(authorId, { ...input, pageId });
  }

  async listPagePosts(userId: string, pageId: string, page: PageOptions): Promise<Page<PostDto>> {
    await this.requirePage(pageId);
    return this.posts.listFeed(userId, { ...page, pageId });
  }
}
