import { ConversationsService } from '../src/services/chat/conversations.service';
import { MembershipService } from '../src/services/chat/membership.service';
import { MessagesService } from '../src/services/chat/messages.service';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('search: người và tin nhắn', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
  });
  afterAll(() => ctx.close());
  beforeEach(() => resetDb(ctx.prisma));

  const names = (res: { body: { items: { name: string }[] } }) => res.body.items.map((p) => p.name);
  const bodies = (res: { body: { items: { body: string }[] } }) => res.body.items.map((m) => m.body);

  it('tìm "dinh hoang duc" ra Đinh Hoàng Đức (cả dạng NFD), không ra người PENDING', async () => {
    await f.user({ email: 'me@demo.test', name: 'Tôi' });
    await f.user({ name: 'Đinh Hoàng Đức'.normalize('NFC') });
    await f.user({ name: 'Nguyễn Văn An' });
    await f.user({ name: 'Đinh Hoàng Đức Chờ Duyệt', status: 'PENDING' });
    const agent = await loginAs(ctx, 'me@demo.test');
    expect(names(await agent.get('/api/search/people').query({ q: 'dinh hoang duc' }))).toEqual(['Đinh Hoàng Đức']);
    expect(names(await agent.get('/api/search/people').query({ q: 'Đinh Hoàng Đức'.normalize('NFD') }))).toEqual(['Đinh Hoàng Đức']);
    expect(names(await agent.get('/api/search/people').query({ q: 'DUC' }))).toEqual(['Đinh Hoàng Đức']);
    const res = await agent.get('/api/search/people').query({ q: 'van an' });
    expect(res.body.nextCursor).toBeNull();
    expect(res.body.items[0]).toMatchObject({ name: 'Nguyễn Văn An', role: 'STUDENT' });
  });

  it('không tự thấy mình; q rỗng → rỗng; % và dấu nháy không làm hỏng truy vấn', async () => {
    await f.user({ email: 'me@demo.test', name: 'Đức Tôi' });
    await f.user({ name: 'Đức Khác' });
    const agent = await loginAs(ctx, 'me@demo.test');
    expect(names(await agent.get('/api/search/people').query({ q: 'duc' }))).toEqual(['Đức Khác']);
    expect((await agent.get('/api/search/people').query({ q: '  ' })).body.items).toEqual([]);
    expect((await agent.get('/api/search/people')).body.items).toEqual([]);
    expect((await agent.get('/api/search/people').query({ q: '%' })).body.items).toEqual([]);
    expect((await agent.get('/api/search/people').query({ q: `'; DROP TABLE "User"; --` })).body.items).toEqual([]);
    expect(await ctx.prisma.user.count()).toBe(2);
    expect((await ctx.http().get('/api/search/people').query({ q: 'duc' })).status).toBe(401);
  });

  it('tìm theo mã SV, mã lớp (lớp học phần và môn), tên khoa đều ra', async () => {
    await f.user({ email: 'me@demo.test', name: 'Tôi' });
    const dept = await ctx.prisma.department.create({ data: { code: 'CNTT', name: 'Công nghệ thông tin' } });
    const lecturer = await f.user({ role: 'LECTURER', name: 'Cô Giáo' });
    const inDept = await f.user({ name: 'Lê Thị Khoa', studentCode: '2021001' });
    await ctx.prisma.user.update({ where: { id: inDept.id }, data: { departmentId: dept.id } });
    const classmate = await f.user({ name: 'Bạn Cùng Lớp', studentCode: '2021002' });
    const course = await ctx.prisma.course.create({ data: { code: 'IT101', name: 'Nhập môn', departmentId: dept.id } });
    const section = await f.section({ lecturerId: lecturer.id, courseId: course.id });
    await f.enroll(classmate.id, section.id);
    const agent = await loginAs(ctx, 'me@demo.test');

    expect(names(await agent.get('/api/search/people').query({ q: '2021001' }))).toEqual(['Lê Thị Khoa']);
    expect(names(await agent.get('/api/search/people').query({ q: 'cong nghe thong tin' }))).toEqual(['Lê Thị Khoa']);
    expect(names(await agent.get('/api/search/people').query({ q: 'it101' })).sort()).toEqual(['Bạn Cùng Lớp', 'Cô Giáo']);
    expect(names(await agent.get('/api/search/people').query({ q: section.code })).sort()).toEqual(['Bạn Cùng Lớp', 'Cô Giáo']);
  });

  it('tìm tin nhắn chỉ trong hội thoại mình tham gia, không dấu, không phân biệt hoa thường', async () => {
    const lecturer = await f.user({ role: 'LECTURER' });
    const a = await f.user({ email: 'a@demo.test', name: 'An' });
    const b = await f.user({ email: 'b@demo.test', name: 'Bình' });
    const c = await f.user({ email: 'c@demo.test', name: 'Cường' });
    const s1 = await f.section({ lecturerId: lecturer.id });
    const s2 = await f.section({ lecturerId: lecturer.id });
    await f.enroll(a.id, s1.id);
    await f.enroll(b.id, s1.id);
    await f.enroll(c.id, s2.id);
    const membership = ctx.app.get(MembershipService);
    const messages = ctx.app.get(MessagesService);
    const conversations = ctx.app.get(ConversationsService);
    await membership.syncSectionMembers(s1.id);
    await membership.syncSectionMembers(s2.id);
    const conv1 = await ctx.prisma.conversation.findFirstOrThrow({ where: { sectionId: s1.id, type: 'SECTION' } });
    const conv2 = await ctx.prisma.conversation.findFirstOrThrow({ where: { sectionId: s2.id, type: 'SECTION' } });
    await messages.sendMessage(a.id, { conversationId: conv1.id, clientId: '1', body: 'Nộp BÀI tập Giải tích hôm nay' });
    await messages.sendMessage(c.id, { conversationId: conv2.id, clientId: '2', body: 'Bài tập giải tích của lớp khác' });
    await messages.sendMessage(a.id, { conversationId: conv1.id, clientId: '3', body: 'giảm 100% học phí' });

    const agentB = await loginAs(ctx, 'b@demo.test');
    const res = await agentB.get('/api/search/messages').query({ q: 'bai tap giai tich' });
    expect(res.status).toBe(200);
    expect(bodies(res)).toEqual(['Nộp BÀI tập Giải tích hôm nay']);
    expect(res.body.items[0]).toMatchObject({ conversationId: conv1.id, sender: { id: a.id, name: 'An' } });
    expect(res.body.nextCursor).toBeNull();

    const agentC = await loginAs(ctx, 'c@demo.test');
    expect(bodies(await agentC.get('/api/search/messages').query({ q: 'giai tich' }))).toEqual(['Bài tập giải tích của lớp khác']);
    // % là ký tự thường, không phải ký tự đại diện.
    expect(bodies(await agentB.get('/api/search/messages').query({ q: '%' }))).toEqual(['giảm 100% học phí']);
    expect((await agentB.get('/api/search/messages').query({ q: '' })).body.items).toEqual([]);

    // Rút khỏi lớp → không còn tìm được tin cũ.
    await ctx.prisma.enrollment.updateMany({ where: { userId: b.id }, data: { status: 'WITHDRAWN' } });
    await membership.syncSectionMembers(s1.id);
    expect((await agentB.get('/api/search/messages').query({ q: 'giai tich' })).body.items).toEqual([]);
  });

  it('tìm tin nhắn phân trang bằng cursor', async () => {
    const a = await f.user({ email: 'a@demo.test' });
    const b = await f.user();
    const messages = ctx.app.get(MessagesService);
    const conversations = ctx.app.get(ConversationsService);
    const direct = await conversations.openDirect(a.id, b.id, {});
    for (let i = 0; i < 3; i++) {
      await messages.sendMessage(a.id, { conversationId: direct.id, clientId: `k${i}`, body: `học bài ${i}` });
      await sleep(5);
    }
    const agent = await loginAs(ctx, 'a@demo.test');
    const p1 = await agent.get('/api/search/messages').query({ q: 'hoc bai', limit: 2 });
    expect(bodies(p1)).toEqual(['học bài 2', 'học bài 1']);
    const p2 = await agent.get('/api/search/messages').query({ q: 'hoc bai', limit: 2, cursor: p1.body.nextCursor });
    expect(bodies(p2)).toEqual(['học bài 0']);
    expect(p2.body.nextCursor).toBeNull();
  });
});
