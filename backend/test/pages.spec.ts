import { EventsService } from '../src/services/feed/events.service';
import { PagesService } from '../src/services/feed/pages.service';
import { PostsService } from '../src/services/feed/posts.service';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

const NIL = '00000000-0000-4000-8000-000000000000';

describe('pages: trang chính thức và sự kiện', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let pages: PagesService;
  let events: EventsService;
  let posts: PostsService;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
    pages = ctx.app.get(PagesService);
    events = ctx.app.get(EventsService);
    posts = ctx.app.get(PostsService);
  });
  afterAll(() => ctx.close());
  beforeEach(() => resetDb(ctx.prisma));

  async function setup() {
    const admin = await f.user({ role: 'ADMIN', email: 'admin@demo.test' });
    const staff = await f.user({ email: 'cb@demo.test', name: 'Cán Bộ Đoàn' });
    const sv = await f.user({ email: 'sv@demo.test' });
    const page = await pages.createPage(admin.id, { name: 'Đoàn Thanh niên', kind: 'CLUB' });
    await pages.addPageAdmin(admin.id, page.id, staff.id);
    return { admin, staff, sv, page };
  }

  it('chỉ ADMIN tạo trang và gán quản trị trang', async () => {
    const { admin, staff, sv, page } = await setup();
    await expect(pages.createPage(sv.id, { name: 'Giả', kind: 'CLUB' })).rejects.toMatchObject({ status: 403 });
    await expect(pages.createPage(staff.id, { name: 'Giả', kind: 'CLUB' })).rejects.toMatchObject({ status: 403 });
    await expect(pages.createPage(admin.id, { name: '', kind: 'CLUB' })).rejects.toMatchObject({ status: 422 });
    await expect(pages.createPage(admin.id, { name: 'X', kind: 'LAB' as never })).rejects.toMatchObject({ status: 422 });
    await expect(pages.addPageAdmin(staff.id, page.id, sv.id)).rejects.toMatchObject({ status: 403 });
    await expect(pages.addPageAdmin(admin.id, NIL, sv.id)).rejects.toMatchObject({ status: 404 });
    await expect(pages.addPageAdmin(admin.id, page.id, NIL)).rejects.toMatchObject({ status: 404 });
    await pages.addPageAdmin(admin.id, page.id, staff.id); // lặp lại không lỗi
    expect(await ctx.prisma.pageAdmin.count({ where: { pageId: page.id } })).toBe(1);
    const a = await loginAs(ctx, 'sv@demo.test');
    expect((await a.post('/api/pages').send({ name: 'Giả', kind: 'CLUB' })).status).toBe(403);
    const ad = await loginAs(ctx, 'admin@demo.test');
    const created = await ad.post('/api/pages').send({ name: 'Phòng Đào tạo', kind: 'OFFICE' });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ name: 'Phòng Đào tạo', kind: 'OFFICE' });
  });

  it('không phải PageAdmin đăng bài trang → 403; tạo sự kiện → 403', async () => {
    const { sv, admin, page } = await setup();
    await expect(pages.createPagePost(sv.id, page.id, { topic: 'EVENT', body: 'Thông báo' })).rejects.toMatchObject({ status: 403 });
    await expect(pages.createPagePost(admin.id, page.id, { topic: 'EVENT', body: 'Admin chưa là PageAdmin' })).rejects.toMatchObject({ status: 403 });
    await expect(events.createEvent(sv.id, page.id, { title: 'Hội thao', place: 'Sân A', startsAt: '2026-12-20T01:00:00Z' })).rejects.toMatchObject({ status: 403 });
    const a = await loginAs(ctx, 'sv@demo.test');
    expect((await a.post(`/api/pages/${page.id}/posts`).send({ topic: 'EVENT', body: 'x' })).status).toBe(403);
    expect((await a.post(`/api/pages/${page.id}/events`).send({ title: 'x', place: 'y', startsAt: '2026-12-20T01:00:00Z' })).status).toBe(403);
    // đăng qua /api/posts với pageId cũng bị chặn
    expect((await a.post('/api/posts').send({ topic: 'EVENT', body: 'x', pageId: page.id })).status).toBe(403);
    expect(await ctx.prisma.post.count()).toBe(0);
    expect(await ctx.prisma.event.count()).toBe(0);
  });

  it('PageAdmin đăng bài: hiện ở bảng tin chính gắn tên trang, và ở trang; sự kiện + tham gia', async () => {
    const { staff, sv, page } = await setup();
    const post = await pages.createPagePost(staff.id, page.id, { topic: 'EVENT', body: 'Chào mừng tân sinh viên' });
    expect(post.page).toEqual({ id: page.id, name: 'Đoàn Thanh niên', kind: 'CLUB' });
    const main = await posts.listFeed(sv.id, {});
    expect(main.items[0]).toMatchObject({ id: post.id, page: { id: page.id, name: 'Đoàn Thanh niên' } });
    await posts.createPost(sv.id, { topic: 'LIFE', body: 'bài thường' });
    expect((await posts.listFeed(sv.id, {})).items.find((p) => p.body === 'bài thường')?.page).toBeNull();
    const onPage = await pages.listPagePosts(sv.id, page.id, {});
    expect(onPage.items.map((p) => p.id)).toEqual([post.id]);

    const ev = await events.createEvent(staff.id, page.id, { title: 'Ngày hội', place: 'Hội trường A', startsAt: '2026-12-20T01:00:00Z' });
    await expect(events.createEvent(staff.id, page.id, { title: 'Ngày hội', place: 'A', startsAt: 'không phải ngày' })).rejects.toMatchObject({ status: 422 });
    await expect(events.createEvent(staff.id, page.id, { title: 'Ngày hội', place: 'A', startsAt: '2026-12-20T08:00:00' })).rejects.toMatchObject({ status: 422 });
    await expect(events.createEvent(staff.id, page.id, { title: '', place: 'A', startsAt: '2026-12-20T01:00:00Z' })).rejects.toMatchObject({ status: 422 });
    expect(ev).toMatchObject({ pageId: page.id, attendeeCount: 0, attending: false, startsAt: '2026-12-20T01:00:00.000Z' });

    expect(await events.attend(sv.id, ev.id)).toEqual({ attending: true, attendeeCount: 1 });
    expect(await events.attend(sv.id, ev.id)).toEqual({ attending: true, attendeeCount: 1 }); // idempotent
    expect(await ctx.prisma.eventAttendee.count()).toBe(1);
    const list = await events.listPageEvents(sv.id, page.id, {});
    expect(list.items[0]).toMatchObject({ id: ev.id, attendeeCount: 1, attending: true });
    expect((await events.listPageEvents(staff.id, page.id, {})).items[0]).toMatchObject({ attendeeCount: 1, attending: false });
    expect(await events.attend(sv.id, ev.id, false)).toEqual({ attending: false, attendeeCount: 0 });
    expect(await events.attend(sv.id, ev.id, false)).toEqual({ attending: false, attendeeCount: 0 });
    await expect(events.attend(sv.id, NIL)).rejects.toMatchObject({ status: 404 });

    // qua HTTP
    const a = await loginAs(ctx, 'sv@demo.test');
    const joined = await a.post(`/api/events/${ev.id}/attend`);
    expect(joined.status).toBe(200);
    expect(joined.body).toEqual({ attending: true, attendeeCount: 1 });
    expect((await a.delete(`/api/events/${ev.id}/attend`)).body).toEqual({ attending: false, attendeeCount: 0 });
    const detail = await a.get(`/api/pages/${page.id}`);
    expect(detail.body).toMatchObject({ id: page.id, name: 'Đoàn Thanh niên', kind: 'CLUB', isAdmin: false });
    const detailStaff = await (await loginAs(ctx, 'cb@demo.test')).get(`/api/pages/${page.id}`);
    expect(detailStaff.body.isAdmin).toBe(true);
    const evs = await a.get(`/api/pages/${page.id}/events`);
    expect(evs.body.items).toHaveLength(1);
    expect(evs.body.nextCursor).toBeNull();
    expect((await a.get(`/api/pages/${NIL}`)).status).toBe(404);
    // offset +07:00 được nhận (tạo sau cùng để không đổi thứ tự danh sách ở trên)
    await expect(events.createEvent(staff.id, page.id, { title: 'Muộn', place: 'A', startsAt: '2026-12-21T08:00:00+07:00' })).resolves.toMatchObject({ startsAt: '2026-12-21T01:00:00.000Z' });
  });

  it('danh sách sự kiện và bài của trang phân trang bằng cursor đục', async () => {
    const { staff, sv, page } = await setup();
    for (let i = 0; i < 3; i++) {
      await events.createEvent(staff.id, page.id, { title: `Sự kiện ${i}`, place: 'P', startsAt: `2026-12-2${i}T01:00:00Z` });
      ctx.clock.advance(1000);
      await pages.createPagePost(staff.id, page.id, { topic: 'EVENT', body: `bài ${i}` });
    }
    const e1 = await events.listPageEvents(sv.id, page.id, { limit: 2 });
    expect(e1.items.map((e) => e.title)).toEqual(['Sự kiện 0', 'Sự kiện 1']);
    const e2 = await events.listPageEvents(sv.id, page.id, { limit: 2, cursor: e1.nextCursor! });
    expect(e2.items.map((e) => e.title)).toEqual(['Sự kiện 2']);
    expect(e2.nextCursor).toBeNull();
    const p1 = await pages.listPagePosts(sv.id, page.id, { limit: 2 });
    expect(p1.items).toHaveLength(2);
    expect(p1.nextCursor).not.toBeNull();
    const p2 = await pages.listPagePosts(sv.id, page.id, { limit: 2, cursor: p1.nextCursor! });
    expect(p2.items).toHaveLength(1);
  });
});
