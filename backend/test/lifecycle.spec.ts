import { EventEmitter2 } from '@nestjs/event-emitter';
import { LIFECYCLE_EVENTS, type SectionArchivedEvent } from '@utt/shared';
import { ChatAccessService } from '../src/services/chat/chat-access.service';
import { MembershipService } from '../src/services/chat/membership.service';
import { MessagesService } from '../src/services/chat/messages.service';
import { LifecycleService } from '../src/services/classes/lifecycle.service';
import { AppError } from '../src/utils/errors';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

const DAY = 86_400_000;

describe('vòng đời lớp', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let life: LifecycleService;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
    life = ctx.app.get(LifecycleService);
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.clock.set('2026-12-08T03:00:00Z');
  });

  async function setup(status: 'ACTIVE' | 'CLOSING' | 'ARCHIVED' = 'ACTIVE') {
    const lecturer = await f.user({ role: 'LECTURER', email: 'gv@demo.test', name: 'Giảng Viên A' });
    const other = await f.user({ role: 'LECTURER', email: 'gv2@demo.test', name: 'Giảng Viên B' });
    const sv1 = await f.user({ email: 'sv1@demo.test', name: 'Sinh Viên Một' });
    const sv2 = await f.user({ email: 'sv2@demo.test', name: 'Sinh Viên Hai' });
    const stranger = await f.user({ email: 'la@demo.test', name: 'Người Lạ' });
    const section = await f.section({ lecturerId: lecturer.id, status });
    await f.enroll(sv1.id, section.id);
    await f.enroll(sv2.id, section.id);
    await ctx.app.get(MembershipService).syncSectionMembers(section.id);
    const chat = await ctx.prisma.conversation.findFirstOrThrow({ where: { sectionId: section.id, type: 'SECTION' } });
    const ann = await ctx.prisma.conversation.findFirstOrThrow({ where: { sectionId: section.id, type: 'ANNOUNCEMENT' } });
    return { lecturer, other, sv1, sv2, stranger, section, chat, ann };
  }
  const status = async (id: string) => (await ctx.prisma.classSection.findUniqueOrThrow({ where: { id } })).status;

  it('closeSection → CLOSING, closingAt=now, cả lớp nhận notify "section.closing"', async () => {
    const { lecturer, sv1, sv2, section } = await setup();
    await life.closeSection(section.id, lecturer.id);
    const row = await ctx.prisma.classSection.findUniqueOrThrow({ where: { id: section.id } });
    expect(row.status).toBe('CLOSING');
    expect(row.closingAt?.toISOString()).toBe(ctx.clock.now().toISOString());
    const ns = await ctx.prisma.notification.findMany({ where: { type: 'section.closing' } });
    expect(ns.map((n) => n.userId).sort()).toEqual([sv1.id, sv2.id].sort());
    expect(ns[0].payload).toMatchObject({ url: `/classes/${section.id}` });
    // kết thúc lần hai → 409
    await expect(life.closeSection(section.id, lecturer.id)).rejects.toMatchObject({ status: 409 });
  });

  it('giảng viên khác (hoặc SV) kết thúc lớp → 403', async () => {
    const { other, section } = await setup();
    await expect(life.closeSection(section.id, other.id)).rejects.toBeInstanceOf(AppError);
    await expect(life.closeSection(section.id, other.id)).rejects.toMatchObject({ status: 403 });
    expect((await (await loginAs(ctx, 'gv2@demo.test')).post(`/api/sections/${section.id}/close`)).status).toBe(403);
    expect((await (await loginAs(ctx, 'sv1@demo.test')).post(`/api/sections/${section.id}/close`)).status).toBe(403);
    expect(await status(section.id)).toBe('ACTIVE');
  });

  it('ngày 13 mở lại → ACTIVE; sau ARCHIVED mở lại → 409', async () => {
    const { lecturer, section } = await setup();
    const gv = await loginAs(ctx, 'gv@demo.test');
    expect((await gv.post(`/api/sections/${section.id}/close`)).status).toBe(200);
    ctx.clock.advance(13 * DAY);
    expect(await life.archiveDueSections(ctx.clock.now())).toBe(0);
    expect((await gv.post(`/api/sections/${section.id}/reopen`)).status).toBe(200);
    const row = await ctx.prisma.classSection.findUniqueOrThrow({ where: { id: section.id } });
    expect(row.status).toBe('ACTIVE');
    expect(row.closingAt).toBeNull();
    // đang ACTIVE thì mở lại → 409
    await expect(life.reopenSection(section.id, lecturer.id)).rejects.toMatchObject({ status: 409 });

    await life.closeSection(section.id, lecturer.id);
    ctx.clock.advance(14 * DAY);
    expect(await life.archiveDueSections(ctx.clock.now())).toBe(1);
    const res = await gv.post(`/api/sections/${section.id}/reopen`);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFLICT');
  });

  it('quá 14 ngày nhưng job lưu trữ chưa chạy → mở lại bị 409', async () => {
    const { lecturer, section } = await setup();
    await life.closeSection(section.id, lecturer.id);
    ctx.clock.advance(14 * DAY);
    await expect(life.reopenSection(section.id, lecturer.id)).rejects.toMatchObject({ status: 409, code: 'CONFLICT' });
    expect(await status(section.id)).toBe('CLOSING');
  });

  it('archiveDueSections: CLOSING đủ 14 ngày → ARCHIVED; ACTIVE quá endDate+30 ngày → ARCHIVED; trả 2', async () => {
    const bare = async (status: 'ACTIVE' | 'CLOSING') => {
      const gv = await f.user({ role: 'LECTURER' });
      return { section: await f.section({ lecturerId: gv.id, status }) };
    };
    const a = await bare('CLOSING');
    await ctx.prisma.classSection.update({ where: { id: a.section.id }, data: { closingAt: new Date(ctx.clock.now().getTime() - 14 * DAY) } });
    const b = await bare('ACTIVE');
    await ctx.prisma.semester.update({ where: { id: b.section.semesterId }, data: { endDate: new Date(ctx.clock.now().getTime() - 30 * DAY) } });
    // các lớp chưa tới hạn
    const c = await bare('CLOSING');
    await ctx.prisma.classSection.update({ where: { id: c.section.id }, data: { closingAt: new Date(ctx.clock.now().getTime() - 13 * DAY) } });
    const d = await bare('ACTIVE');
    await ctx.prisma.semester.update({ where: { id: d.section.semesterId }, data: { endDate: new Date(ctx.clock.now().getTime() - 29 * DAY) } });

    const archived: string[] = [];
    const on = (e: SectionArchivedEvent) => archived.push(e.sectionId);
    ctx.app.get(EventEmitter2).on(LIFECYCLE_EVENTS.sectionArchived, on);
    try {
      expect(await life.archiveDueSections(ctx.clock.now())).toBe(2);
    } finally {
      ctx.app.get(EventEmitter2).off(LIFECYCLE_EVENTS.sectionArchived, on);
    }
    expect(archived.sort()).toEqual([a.section.id, b.section.id].sort());
    expect(await status(a.section.id)).toBe('ARCHIVED');
    expect(await status(b.section.id)).toBe('ARCHIVED');
    expect(await status(c.section.id)).toBe('CLOSING');
    expect(await status(d.section.id)).toBe('ACTIVE');
    expect((await ctx.prisma.classSection.findUniqueOrThrow({ where: { id: a.section.id } })).archivedAt).not.toBeNull();
    expect(await life.archiveDueSections(ctx.clock.now())).toBe(0); // idempotent
  });

  it('trước endDate 3 ngày, giảng viên nhận nhắc kết thúc một lần', async () => {
    const { lecturer, sv1, section } = await setup();
    const end = new Date('2026-12-20T00:00:00Z');
    await ctx.prisma.semester.update({ where: { id: section.semesterId }, data: { endDate: end } });
    ctx.clock.set(new Date(end.getTime() - 4 * DAY));
    expect(await life.remindEndingSections(ctx.clock.now())).toBe(0);
    ctx.clock.set(new Date(end.getTime() - 3 * DAY));
    expect(await life.remindEndingSections(ctx.clock.now())).toBe(1);
    expect(await life.remindEndingSections(ctx.clock.now())).toBe(0);
    ctx.clock.set(new Date(end.getTime() - 1 * DAY));
    expect(await life.remindEndingSections(ctx.clock.now())).toBe(0);
    const ns = await ctx.prisma.notification.findMany({ where: { type: 'section.end_reminder' } });
    expect(ns).toHaveLength(1);
    expect(ns[0].userId).toBe(lecturer.id);
    expect(ns[0].userId).not.toBe(sv1.id);
    expect(ns[0].payload).toMatchObject({ sectionId: section.id, url: `/classes/${section.id}` });
  });

  it('CLOSING gửi tin được; ARCHIVED đọc được, gửi → 409', async () => {
    const { lecturer, sv1, section, chat, ann } = await setup();
    await life.closeSection(section.id, lecturer.id);
    const sv = await loginAs(ctx, 'sv1@demo.test');
    expect((await sv.post(`/api/conversations/${chat.id}/messages`).send({ clientId: 'k-1', body: 'vẫn nhắn được' })).status).toBe(201);
    const gv = await loginAs(ctx, 'gv@demo.test');
    expect((await gv.post(`/api/conversations/${ann.id}/messages`).send({ clientId: 'k-2', body: 'thông báo' })).status).toBe(201);

    ctx.clock.advance(14 * DAY);
    await life.archiveDueSections(ctx.clock.now());
    expect(await status(section.id)).toBe('ARCHIVED');
    const read = await sv.get(`/api/conversations/${chat.id}/messages`);
    expect(read.status).toBe(200);
    expect(read.body.items.map((m: { body: string }) => m.body)).toContain('vẫn nhắn được');
    const post = await sv.post(`/api/conversations/${chat.id}/messages`).send({ clientId: 'k-3', body: 'muộn' });
    expect(post.status).toBe(409);
    expect(post.body.code).toBe('CONFLICT');
    expect((await gv.post(`/api/conversations/${ann.id}/messages`).send({ clientId: 'k-4', body: 'muộn' })).status).toBe(409);
    // ANNOUNCEMENT: SV vẫn 403 (không phải 409)
    expect((await sv.post(`/api/conversations/${ann.id}/messages`).send({ clientId: 'k-5', body: 'x' })).status).toBe(403);
    await expect(ctx.app.get(ChatAccessService).assertCanPost(sv1.id, chat.id)).rejects.toMatchObject({ status: 409 });
  });

  it('ARCHIVED: người không phải thành viên cũ đọc tin → 403', async () => {
    const { lecturer, sv1, sv2, section, chat } = await setup();
    const messages = ctx.app.get(MessagesService);
    await messages.sendMessage(sv1.id, { conversationId: chat.id, clientId: 'z-1', body: 'xin chào' });
    // sv2 rút môn trước khi lớp lưu trữ
    await ctx.prisma.enrollment.updateMany({ where: { userId: sv2.id, sectionId: section.id }, data: { status: 'WITHDRAWN' } });
    await ctx.app.get(MembershipService).syncSectionMembers(section.id);
    await life.closeSection(section.id, lecturer.id);
    ctx.clock.advance(14 * DAY);
    await life.archiveDueSections(ctx.clock.now());

    expect((await (await loginAs(ctx, 'sv1@demo.test')).get(`/api/conversations/${chat.id}/messages`)).status).toBe(200);
    expect((await (await loginAs(ctx, 'gv@demo.test')).get(`/api/conversations/${chat.id}/messages`)).status).toBe(200);
    expect((await (await loginAs(ctx, 'la@demo.test')).get(`/api/conversations/${chat.id}/messages`)).status).toBe(403);
    expect((await (await loginAs(ctx, 'sv2@demo.test')).get(`/api/conversations/${chat.id}/messages`)).status).toBe(403);
  });

  it('ARCHIVED: thành viên cũ (rời sau khi lưu trữ) đọc được cả tin lẫn tệp đính kèm; người rời trước thì không', async () => {
    const { lecturer, sv1, sv2, section, chat } = await setup();
    const a1 = await loginAs(ctx, 'sv1@demo.test');
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const file = (await a1.post('/api/uploads').attach('file', png, { filename: 'a.png', contentType: 'image/png' })).body;
    await ctx.app.get(MessagesService).sendMessage(sv1.id, { conversationId: chat.id, clientId: 'att-1', body: 'ảnh', attachmentIds: [file.id] });
    await life.closeSection(section.id, lecturer.id);
    ctx.clock.advance(14 * DAY);
    await life.archiveDueSections(ctx.clock.now());
    const archivedAt = (await ctx.prisma.classSection.findUniqueOrThrow({ where: { id: section.id } })).archivedAt!;
    await ctx.prisma.conversationMember.updateMany({ where: { conversationId: chat.id, userId: sv2.id }, data: { leftAt: new Date(archivedAt.getTime() + DAY) } });

    const sv = await loginAs(ctx, 'sv2@demo.test');
    expect((await sv.get(`/api/conversations/${chat.id}/messages`)).status).toBe(200);
    expect((await sv.get(`/api/attachments/${file.id}/content`)).status).toBe(200);
    expect((await (await loginAs(ctx, 'la@demo.test')).get(`/api/attachments/${file.id}/content`)).status).toBe(403);
  });

  describe('POST /api/dev/clock', () => {
    it('ADMIN trong DEMO_MODE đặt giờ, lớp tới hạn được lưu trữ ngay', async () => {
      const { lecturer, section } = await setup();
      await life.closeSection(section.id, lecturer.id);
      await f.user({ role: 'ADMIN', email: 'admin@demo.test' });
      const admin = await loginAs(ctx, 'admin@demo.test');
      const res = await admin.post('/api/dev/clock').send({ offsetDays: 15 });
      expect(res.status).toBe(200);
      expect(res.body.archived).toBe(1);
      expect(new Date(res.body.now).getTime()).toBe(new Date('2026-12-23T03:00:00Z').getTime());
      expect(await status(section.id)).toBe('ARCHIVED');
      expect((await admin.post('/api/dev/clock').send({ offsetDays: 'x' })).status).toBe(422);
      expect((await (await loginAs(ctx, 'gv@demo.test')).post('/api/dev/clock').send({ offsetDays: 1 })).status).toBe(403);
    });

    it('DEMO_MODE=false → 404', async () => {
      const off = await bootApp({ DEMO_MODE: 'false' });
      try {
        await makeFactories(off.prisma).user({ role: 'ADMIN', email: 'admin@demo.test' });
        // không đăng nhập demo được khi DEMO_MODE=false, nên chỉ cần route không tồn tại với mọi người
        const res = await off.http().post('/api/dev/clock').send({ offsetDays: 1 });
        expect(res.status).toBe(404);
      } finally {
        await off.close();
      }
    });
  });
});
