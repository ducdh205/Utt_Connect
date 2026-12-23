import { runSeed } from '../seeds/seed';
import { BAD_POST_MARKER, runContentSeed } from '../seeds/seed-demo-content';
import { AiService } from '../src/services/ai/ai.service';
import { ClassesService } from '../src/services/classes/classes.service';
import { SocialGroupsService } from '../src/services/groups/social-groups.service';
import { ListingsService } from '../src/services/market/listings.service';
import { bootApp, resetDb, type Ctx } from './helpers';

describe('seed nội dung demo', () => {
  let ctx: Ctx;
  let ms = 0;

  beforeAll(async () => {
    ctx = await bootApp();
    await resetDb(ctx.prisma);
    await runSeed(ctx.prisma);
    const t0 = Date.now();
    await runContentSeed(ctx.app);
    ms = Date.now() - t0;
    console.log(`THỜI GIAN seed nội dung: ${ms} ms`);
  }, 180_000);
  afterAll(async () => {
    await resetDb(ctx.prisma);
    await ctx.close();
  });

  it('đủ số lượng: 40 bài thường, 200 tin, 15 tài liệu có đoạn, 12 tin bán, 1 trang 2 sự kiện', async () => {
    expect(await ctx.prisma.post.count({ where: { groupId: null } })).toBe(40);
    expect(await ctx.prisma.message.count()).toBe(200);
    expect(await ctx.prisma.document.count()).toBe(15);
    const withChunks = await ctx.prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(DISTINCT "documentId") AS n FROM "DocumentChunk"`;
    expect(Number(withChunks[0].n)).toBe(15);
    expect(await ctx.prisma.listing.count()).toBe(12);
    expect(await ctx.prisma.page.count()).toBe(1);
    expect(await ctx.prisma.event.count()).toBe(2);
    expect(await ctx.prisma.post.count({ where: { body: { contains: BAD_POST_MARKER } } })).toBe(1);
    expect(await ctx.prisma.report.count()).toBe(0);
  });

  it('tin nhắn nằm trong hội thoại lớp và rải theo thời gian', async () => {
    const convs = await ctx.prisma.message.groupBy({ by: ['conversationId'], _count: true });
    expect(convs.length).toBeGreaterThanOrEqual(3);
    const types = await ctx.prisma.conversation.findMany({ where: { id: { in: convs.map((c) => c.conversationId) } }, select: { type: true } });
    expect(types.every((t) => t.type === 'SECTION')).toBe(true);
    const span = await ctx.prisma.message.aggregate({ _min: { createdAt: true }, _max: { createdAt: true } });
    expect(span._max.createdAt!.getTime() - span._min.createdAt!.getTime()).toBeGreaterThan(86_400_000);
  });

  it('giáo trình của môn sv2 học được gợi ý cho sv2', async () => {
    const sv2 = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'sv2@demo.test' } });
    const items = await ctx.app.get(ListingsService, { strict: false }).suggestListings(sv2.id);
    const mine = (await ctx.app.get(ClassesService, { strict: false }).listMySections(sv2.id)).items.map((s) => s.course.id);
    expect(items[0].courseId && mine.includes(items[0].courseId)).toBe(true);
  });

  it('trợ lý AI của sv1 trả lời có nguồn từ tài liệu đã nạp', async () => {
    const sv1 = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'sv1@demo.test' } });
    const course = await ctx.prisma.course.findUniqueOrThrow({ where: { code: 'INT1340' } });
    const r = await ctx.app.get(AiService, { strict: false }).ask(sv1.id, course.id, 'Mô hình thác nước gồm những giai đoạn nào?');
    expect(r.sources.length).toBeGreaterThan(0);
    expect(r.sources[0].title).toContain('Quy trình phát triển phần mềm');
  });

  it('4 hội nhóm: 2 công khai, 1 riêng tư, 1 ẩn, đều có thành viên và bài', async () => {
    const groups = await ctx.prisma.socialGroup.findMany({
      include: { members: { where: { status: 'ACTIVE' } }, posts: { where: { pendingAt: null, hiddenAt: null } } },
    });
    expect(groups.map((g) => g.visibility).sort()).toEqual(['PRIVATE', 'PUBLIC', 'PUBLIC', 'SECRET']);
    for (const g of groups) {
      expect(g.members.length).toBeGreaterThanOrEqual(4);
      expect(g.members.filter((m) => m.role === 'LEADER')).toHaveLength(1);
      expect(g.posts.length).toBeGreaterThanOrEqual(2);
      expect(g.posts.filter((p) => p.pinnedAt)).toHaveLength(1);
      expect(g.posts.every((p) => p.createdAt >= g.createdAt)).toBe(true);
    }
  });

  it('sv1 là trưởng một nhóm có yêu cầu và bài đang chờ duyệt, và được mời vào nhóm ẩn', async () => {
    const sv1 = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'sv1@demo.test' } });
    const { items } = await ctx.app.get(SocialGroupsService, { strict: false }).mine(sv1.id);
    const led = items.filter((g) => g.myRole === 'LEADER');
    expect(led).toHaveLength(1);
    expect(led[0].pendingMembers).toBeGreaterThanOrEqual(1);
    expect(led[0].pendingPosts).toBeGreaterThanOrEqual(1);
    expect(items.filter((g) => g.myStatus === 'INVITED').map((g) => g.visibility)).toEqual(['SECRET']);
  });

  it('chạy lại không nhân đôi dữ liệu', async () => {
    await runContentSeed(ctx.app);
    expect(await ctx.prisma.socialGroup.count()).toBe(4);
    expect(await ctx.prisma.post.count({ where: { groupId: null } })).toBe(40);
    expect(await ctx.prisma.message.count()).toBe(200);
    expect(await ctx.prisma.document.count()).toBe(15);
    expect(await ctx.prisma.listing.count()).toBe(12);
  }, 120_000);

  it('đủ nhanh để demo:reset dưới 120 giây', () => {
    expect(ms).toBeLessThan(60_000);
  });
});
