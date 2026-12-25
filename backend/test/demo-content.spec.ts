import { COMMUNITY_KINDS, COMMUNITY_RULES } from '@utt/shared';
import { runSeed } from '../seeds/seed';
import { BAD_POST_MARKER, runContentSeed } from '../seeds/seed-demo-content';
import { AiService } from '../src/services/ai/ai.service';
import { AttachmentsService } from '../src/services/chat/attachments.service';
import { ClassesService } from '../src/services/classes/classes.service';
import { CommunityPostsService } from '../src/services/community/community-posts.service';
import { GroupMembersService } from '../src/services/groups/group-members.service';
import { SocialGroupsService } from '../src/services/groups/social-groups.service';
import { ListingsService } from '../src/services/market/listings.service';
import { BlocksService } from '../src/services/moderation/blocks.service';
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

  describe('Cộng đồng', () => {
    const userId = async (email: string) => (await ctx.prisma.user.findUniqueOrThrow({ where: { email } })).id;
    const service = () => ctx.app.get(CommunityPostsService, { strict: false });

    it('mỗi mục đang mở có ít nhất 3 bài, mục có bên đăng thì đủ cả hai bên', async () => {
      const viewer = await userId('sv30@demo.test');
      for (const kind of COMMUNITY_KINDS) {
        const { items } = await service().list(viewer, { kind });
        expect([kind, items.length >= 3]).toEqual([kind, true]);
        const sides = COMMUNITY_RULES[kind].sides ? ['OFFER', 'SEEK'] : [null];
        expect([kind, [...new Set(items.map((p) => p.side))].sort()]).toEqual([kind, sides]);
      }
      expect(await ctx.prisma.communityPost.count()).toBeGreaterThanOrEqual(18);
      expect(await ctx.prisma.communityPost.count({ where: { doneAt: { not: null } } })).toBeGreaterThanOrEqual(2);
    });

    it('ít nhất 4 bài có ảnh; người khác mở được từng ảnh, ảnh có kích thước và nhẹ hơn 60 KB', async () => {
      const viewer = await userId('sv30@demo.test');
      const photos = await ctx.prisma.attachment.findMany({ where: { communityPostId: { not: null } } });
      expect(new Set(photos.map((p) => p.communityPostId)).size).toBeGreaterThanOrEqual(4);
      for (const photo of photos) {
        expect(photo).toMatchObject({ mime: 'image/jpeg', width: expect.any(Number), height: expect.any(Number) });
        const parts: Buffer[] = [];
        const { stream } = await ctx.app.get(AttachmentsService, { strict: false }).open(viewer, photo.id);
        for await (const part of stream) parts.push(part as Buffer);
        const file = Buffer.concat(parts);
        expect(file.length).toBe(photo.size);
        expect(file.length).toBeLessThan(60 * 1024);
      }
    });

    it('sv1 có bài của mình và ít nhất 2 bài đã lưu', async () => {
      const sv1 = await userId('sv1@demo.test');
      expect((await service().mine(sv1, {})).items.length).toBeGreaterThanOrEqual(1);
      expect((await service().saved(sv1, {})).items.length).toBeGreaterThanOrEqual(2);
    });

    it('bài rải trong những ngày trước, ngày mất hay nhặt không sau ngày đăng', async () => {
      const posts = await ctx.prisma.communityPost.findMany();
      expect(new Set(posts.map((p) => p.createdAt.getTime())).size).toBe(posts.length);
      for (const p of posts) {
        expect(p.createdAt.getTime()).toBeLessThan(ctx.clock.now().getTime());
        if (p.kind === 'LOST_FOUND') expect(p.happenedOn!.getTime()).toBeLessThan(p.createdAt.getTime());
      }
    });

    it('chạy lại trên dữ liệu đang dùng: không nhân đôi, giữ nguyên bài người dùng đăng, sửa, xóa, bỏ lưu', async () => {
      const sv1 = await userId('sv1@demo.test');
      const [mine] = (await service().mine(sv1, {})).items;
      const [saved] = (await service().saved(sv1, {})).items;
      const own = await service().create(sv1, { kind: 'STUDY_BUDDY', body: 'Bài người dùng tự đăng' });
      await service().update(sv1, mine.id, { body: 'Nội dung người dùng đã sửa' });
      const gone = await ctx.prisma.communityPost.findFirstOrThrow({ where: { authorId: { not: sv1 }, doneAt: null } });
      await service().remove(gone.authorId, gone.id);
      await ctx.prisma.communitySave.deleteMany({ where: { userId: sv1, postId: saved.id } });
      const read = async () => ({
        posts: await ctx.prisma.communityPost.findMany({ orderBy: { id: 'asc' } }),
        saves: await ctx.prisma.communitySave.findMany({ orderBy: { id: 'asc' } }),
        photos: await ctx.prisma.attachment.count(),
      });
      const before = await read();
      expect((await runContentSeed(ctx.app)).community).toBe(0);
      expect(await read()).toEqual(before);
      await ctx.prisma.communityPost.delete({ where: { id: own.id } });
    }, 60_000);

    it('bản demo có từ trước phần Cộng đồng: chạy lại thì chỉ thêm bài Cộng đồng, bài cũ còn nguyên', async () => {
      const total = await ctx.prisma.communityPost.count();
      await ctx.prisma.communityPost.deleteMany();
      const old = await service().create(await userId('sv4@demo.test'), { kind: 'STUDY_BUDDY', body: 'Bài có từ trước' });
      const r = await runContentSeed(ctx.app);
      expect(r).toMatchObject({ skipped: true, community: total });
      expect(await ctx.prisma.communityPost.count()).toBe(total + 1);
      expect((await service().get(old.author.id, old.id)).body).toBe('Bài có từ trước');
      expect(await ctx.prisma.message.count()).toBe(200);
      await ctx.prisma.communityPost.delete({ where: { id: old.id } });
    }, 60_000);
  });

  it('Cài đặt của sv1: chặn sẵn một người không cùng lớp, một nhóm báo mọi bài, một nhóm tắt; đổi rồi chạy lại thì giữ nguyên', async () => {
    const { id: sv1 } = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'sv1@demo.test' } });
    const blocks = ctx.app.get(BlocksService, { strict: false });
    const members = ctx.app.get(GroupMembersService, { strict: false });
    const read = async () => {
      const joined = await ctx.prisma.socialGroupMember.findMany({ where: { userId: sv1, status: 'ACTIVE' } });
      return {
        blocked: (await blocks.listBlocked(sv1)).items.map((u) => u.userId),
        levels: Object.fromEntries(joined.map((m) => [m.groupId, m.notify])),
      };
    };
    const first = await read();
    expect(first.blocked).toHaveLength(1);
    expect(Object.values(first.levels).sort()).toEqual(['ALL', 'OFF']);
    const sections = await ctx.prisma.enrollment.findMany({ where: { userId: sv1 } });
    const shared = { userId: first.blocked[0], sectionId: { in: sections.map((e) => e.sectionId) } };
    expect(await ctx.prisma.enrollment.count({ where: shared })).toBe(0);

    await runContentSeed(ctx.app);
    expect(await read()).toEqual(first);
    await blocks.unblock(sv1, first.blocked[0]);
    for (const id of Object.keys(first.levels)) await members.setNotify(sv1, id, { level: 'RELATED' });
    await runContentSeed(ctx.app);
    const { blocked, levels } = await read();
    expect([blocked, Object.values(levels)]).toEqual([[], ['RELATED', 'RELATED']]);
  }, 60_000);

  it('chạy lại không nhân đôi dữ liệu', async () => {
    const community = await ctx.prisma.communityPost.count();
    await runContentSeed(ctx.app);
    expect(await ctx.prisma.communityPost.count()).toBe(community);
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
