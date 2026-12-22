import { EventEmitter2 } from '@nestjs/event-emitter';
import { CHAT_EVENTS, SOCKET_EVENTS, type MessageHiddenEvent } from '@utt/shared';
import { RedisService } from '../src/config/redis.service';
import { MembershipService } from '../src/services/chat/membership.service';
import { MessageActionsService } from '../src/services/chat/message-actions.service';
import { MessagesService } from '../src/services/chat/messages.service';
import { ClassesService } from '../src/services/classes/classes.service';
import { RosterApplyService } from '../src/services/classes/roster-apply.service';
import { RosterPreviewService } from '../src/services/classes/roster-preview.service';
import { RestrictionsService } from '../src/services/moderation/restrictions.service';
import { SafetyService } from '../src/services/moderation/safety.service';
import { ProfilesService } from '../src/services/users/profiles.service';
import { makeFactories } from './factories';
import { xlsx } from './fixtures/xlsx';
import { bootApp, loginAs, resetDb, socketAs, type Ctx } from './helpers';

const NIL = '00000000-0000-4000-8000-000000000000';

describe('moderation: báo cáo, chặn, hạn chế, quản trị', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let messages: MessagesService;
  let messageActions: MessageActionsService;
  let safety: SafetyService;
  let restrictions: RestrictionsService;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
    messages = ctx.app.get(MessagesService);
    messageActions = ctx.app.get(MessageActionsService);
    safety = ctx.app.get(SafetyService);
    restrictions = ctx.app.get(RestrictionsService);
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    await ctx.app.get(RedisService).client.flushdb(); // thống kê tuần và phiên bắt đầu sạch
    ctx.clock.set('2026-12-08T03:00:00Z');
  });

  async function world() {
    const admin = await f.user({ role: 'ADMIN', email: 'admin@demo.test', name: 'Quản Trị' });
    const mod = await f.user({ role: 'MODERATOR', email: 'mod@demo.test', name: 'Điều Hành' });
    const gv = await f.user({ role: 'LECTURER', email: 'gv@demo.test', name: 'Giảng Viên' });
    const sv1 = await f.user({ email: 'sv1@demo.test', name: 'Sinh Viên Một' });
    const sv2 = await f.user({ email: 'sv2@demo.test', name: 'Sinh Viên Hai' });
    const sv3 = await f.user({ email: 'sv3@demo.test', name: 'Sinh Viên Ba' });
    const section = await f.section({ lecturerId: gv.id });
    for (const u of [sv1, sv2, sv3]) await f.enroll(u.id, section.id);
    await ctx.app.get(MembershipService).syncSectionMembers(section.id);
    const group = await ctx.prisma.conversation.findFirstOrThrow({ where: { sectionId: section.id, type: 'SECTION' } });
    return { admin, mod, gv, sv1, sv2, sv3, section, group };
  }
  const send = (id: string, conversationId: string, body: string, clientId = `c-${Math.random()}`) =>
    messages.sendMessage(id, { conversationId, clientId, body });
  const audits = (action: string) => ctx.prisma.auditLog.findMany({ where: { action } });

  it('ẩn bài, hạn chế, nhập danh sách, đổi vai trò đều sinh AuditLog', async () => {
    const w = await world();
    const post = await ctx.prisma.post.create({ data: { authorId: w.sv1.id, topic: 'STUDY', body: 'bài xấu' } });
    const sv2 = await loginAs(ctx, 'sv2@demo.test');
    const rep = await sv2.post('/api/reports').send({ targetType: 'POST', targetId: post.id, reason: 'Spam' });
    expect(rep.status).toBe(201);
    const mod = await loginAs(ctx, 'mod@demo.test');
    expect((await mod.post(`/api/moderation/reports/${rep.body.id}/hide`).send({})).status).toBe(200);
    expect(await audits('post.hide')).toHaveLength(1);
    expect((await audits('post.hide'))[0]).toMatchObject({ actorId: w.mod.id, targetType: 'Post', targetId: post.id });
    expect((await ctx.prisma.report.findUniqueOrThrow({ where: { id: rep.body.id } })).status).toBe('RESOLVED');
    expect((await audits('report.resolve'))).toHaveLength(1);

    const until = new Date(ctx.clock.now().getTime() + 3_600_000).toISOString();
    expect((await mod.post('/api/moderation/restrictions').send({ userId: w.sv1.id, feature: 'POST', until })).status).toBe(201);
    expect(await audits('user.restrict')).toHaveLength(1);

    const admin = await loginAs(ctx, 'admin@demo.test');
    expect((await admin.patch(`/api/admin/users/${w.sv2.id}/role`).send({ role: 'LECTURER' })).status).toBe(200);
    expect(await audits('user.role_change')).toHaveLength(1);
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: w.sv2.id } })).role).toBe('LECTURER');

    await ctx.prisma.semester.create({ data: { name: 'HK1', startDate: new Date('2026-09-01'), endDate: new Date('2027-01-15') } });
    const rosterPreview = ctx.app.get(RosterPreviewService);
    const rosterApply = ctx.app.get(RosterApplyService);
    const preview = await rosterPreview.previewRoster(
      await xlsx([{ 'Mã SV': '0123456789', 'Họ tên': 'Nguyễn Văn An', Email: 'an@demo.test', 'Mã môn': 'INT1340', 'Tên môn': 'Nhập môn', 'Mã lớp': '01', 'Email GV': 'gv@demo.test' }]),
      w.admin.id,
    );
    await rosterApply.applyRoster(preview.importId, w.admin.id);
    expect(await audits('roster.apply')).toHaveLength(1);
    await ctx.app.get(ClassesService).setLeader(w.admin.id, w.section.id, w.sv3.id, true, 'ADMIN');
    expect(await audits('section.leader')).toHaveLength(1);
  });

  it('bị chặn nhắn riêng → 403; mở hồ sơ → 404 hai chiều; bỏ chặn thì lại được', async () => {
    const w = await world();
    const a = await loginAs(ctx, 'sv1@demo.test');
    const b = await loginAs(ctx, 'sv2@demo.test');
    expect((await a.post('/api/blocks').send({ userId: w.sv2.id })).status).toBe(201);
    expect((await a.post('/api/blocks').send({ userId: w.sv2.id })).status).toBe(200); // chặn lại không lỗi
    expect(await safety.isBlocked(w.sv1.id, w.sv2.id)).toBe(true);
    expect(await safety.isBlocked(w.sv2.id, w.sv1.id)).toBe(true);
    expect(await ctx.app.get(ProfilesService).canMessage(w.sv2.id, w.sv1.id)).toBe(false);
    expect(await ctx.app.get(ProfilesService).canMessage(w.sv1.id, w.sv2.id)).toBe(false);
    expect((await b.post('/api/conversations/direct').send({ userId: w.sv1.id })).status).toBe(403);
    expect((await a.post('/api/conversations/direct').send({ userId: w.sv2.id })).status).toBe(403);
    expect((await b.get(`/api/users/${w.sv1.id}`)).status).toBe(404);
    expect((await a.get(`/api/users/${w.sv2.id}`)).status).toBe(404);
    expect((await a.get('/api/blocks')).body.items).toEqual([expect.objectContaining({ userId: w.sv2.id, name: 'Sinh Viên Hai' })]);
    expect((await b.get('/api/blocks')).body.items).toEqual([]);

    expect((await a.delete(`/api/blocks/${w.sv2.id}`)).status).toBe(200);
    expect(await safety.isBlocked(w.sv1.id, w.sv2.id)).toBe(false);
    expect((await b.get(`/api/users/${w.sv1.id}`)).status).toBe(200);
    expect((await b.post('/api/conversations/direct').send({ userId: w.sv1.id })).status).toBe(200);
  });

  it('không tự chặn mình; chặn người không tồn tại → 404', async () => {
    const w = await world();
    const a = await loginAs(ctx, 'sv1@demo.test');
    expect((await a.post('/api/blocks').send({ userId: w.sv1.id })).status).toBe(422);
    expect((await a.post('/api/blocks').send({ userId: NIL })).status).toBe(404);
  });

  it('chặn sau khi đã có DM: gửi vào DM cũ → 403; nhóm lớp chung vẫn gửi được', async () => {
    const w = await world();
    const a = await loginAs(ctx, 'sv1@demo.test');
    const dm = (await a.post('/api/conversations/direct').send({ userId: w.sv2.id })).body.id as string;
    expect((await a.post(`/api/conversations/${dm}/messages`).send({ clientId: 'd1', body: 'trước chặn' })).status).toBe(201);
    await a.post('/api/blocks').send({ userId: w.sv2.id });
    const b = await loginAs(ctx, 'sv2@demo.test');
    const r = await b.post(`/api/conversations/${dm}/messages`).send({ clientId: 'd2', body: 'sau chặn' });
    expect(r.status).toBe(403);
    expect((await a.post(`/api/conversations/${dm}/messages`).send({ clientId: 'd3', body: 'tôi nhắn' })).status).toBe(403);
    const g = await b.post(`/api/conversations/${w.group.id}/messages`).send({ clientId: 'g1', body: 'vẫn nhóm lớp' });
    expect(g.status).toBe(201);
    expect((await a.get(`/api/conversations/${w.group.id}/messages`)).status).toBe(200);
  });

  it('bài bị ẩn không còn trong listFeed', async () => {
    const w = await world();
    const post = await ctx.prisma.post.create({ data: { authorId: w.sv1.id, topic: 'STUDY', body: 'sắp bị ẩn' } });
    await ctx.prisma.post.create({ data: { authorId: w.sv1.id, topic: 'STUDY', body: 'bài tốt' } });
    const a = await loginAs(ctx, 'sv2@demo.test');
    expect((await a.get('/api/feed')).body.items).toHaveLength(2);
    const rep = await a.post('/api/reports').send({ targetType: 'POST', targetId: post.id, reason: 'Xấu' });
    const mod = await loginAs(ctx, 'mod@demo.test');
    await mod.post(`/api/moderation/reports/${rep.body.id}/hide`).send({});
    const feed = (await a.get('/api/feed')).body.items as { body: string }[];
    expect(feed.map((p) => p.body)).toEqual(['bài tốt']);
  });

  it('MODERATOR đọc hội thoại không bị báo cáo → 403', async () => {
    const w = await world();
    await send(w.sv1.id, w.group.id, 'chuyện lớp');
    const mod = await loginAs(ctx, 'mod@demo.test');
    expect((await mod.get(`/api/conversations/${w.group.id}/messages`)).status).toBe(403);
    expect((await mod.get('/api/conversations')).body.items).toEqual([]);
    const sv1 = await loginAs(ctx, 'sv1@demo.test');
    expect((await sv1.get('/api/moderation/reports')).status).toBe(403);
  });

  it('MODERATOR xem tin bị báo cáo → đúng tin đó + 5 tin liền trước, chỉ cho báo cáo MESSAGE', async () => {
    const w = await world();
    const sent = [];
    for (let i = 0; i < 8; i++) {
      sent.push(await send(i % 2 ? w.sv1.id : w.sv2.id, w.group.id, `tin ${i}`));
      await new Promise((r) => setTimeout(r, 5)); // createdAt do DB đặt, cần khác nhau để thứ tự ổn định
    }
    await send(w.sv3.id, w.group.id, 'tin sau cùng');
    const target = sent[6];
    const a = await loginAs(ctx, 'sv3@demo.test');
    const rep = await a.post('/api/reports').send({ targetType: 'MESSAGE', targetId: target.id, reason: 'Lăng mạ' });
    expect(rep.status).toBe(201);
    const mod = await loginAs(ctx, 'mod@demo.test');
    const ctxRes = await mod.get(`/api/moderation/reports/${rep.body.id}/context`);
    expect(ctxRes.status).toBe(200);
    expect(ctxRes.body.message.body).toBe('tin 6');
    expect(ctxRes.body.before.map((m: { body: string }) => m.body)).toEqual(['tin 1', 'tin 2', 'tin 3', 'tin 4', 'tin 5']);

    const post = await ctx.prisma.post.create({ data: { authorId: w.sv1.id, topic: 'STUDY', body: 'p' } });
    const r2 = await a.post('/api/reports').send({ targetType: 'POST', targetId: post.id, reason: 'x' });
    expect((await mod.get(`/api/moderation/reports/${r2.body.id}/context`)).status).toBe(409);
  });

  it('báo cáo USER không phụ thuộc quyền xem hồ sơ hay việc đã chặn; người không tồn tại → 404; tự báo → 422', async () => {
    const w = await world();
    await ctx.prisma.user.update({ where: { id: w.sv3.id }, data: { profilePolicy: 'NOBODY' } });
    const outsider = await f.user({ email: 'la@demo.test', name: 'Người Lạ' });
    await ctx.prisma.user.update({ where: { id: outsider.id }, data: { profilePolicy: 'CLASSMATES' } });
    const a = await loginAs(ctx, 'sv1@demo.test');
    expect((await a.get(`/api/users/${w.sv3.id}`)).status).not.toBe(200);
    expect((await a.post('/api/reports').send({ targetType: 'USER', targetId: w.sv3.id, reason: 'quấy rối' })).status).toBe(201);
    expect((await a.post('/api/reports').send({ targetType: 'USER', targetId: outsider.id, reason: 'quấy rối' })).status).toBe(201);
    expect((await a.post('/api/blocks').send({ userId: w.sv2.id })).status).toBe(201);
    expect(await safety.isBlocked(w.sv1.id, w.sv2.id)).toBe(true);
    expect((await a.post('/api/reports').send({ targetType: 'USER', targetId: w.sv2.id, reason: 'nhắn tin quấy rối' })).status).toBe(201);
    expect((await a.post('/api/reports').send({ targetType: 'USER', targetId: NIL, reason: 'x' })).status).toBe(404);
    expect((await a.post('/api/reports').send({ targetType: 'USER', targetId: w.sv1.id, reason: 'x' })).status).toBe(422);
  });

  it('báo cáo tin: người ngoài hội thoại → 404; trùng báo cáo đang mở → 409; lý do 1–500 ký tự; loại sai → 422', async () => {
    const w = await world();
    const m = await send(w.sv1.id, w.group.id, 'nội dung');
    const outsider = await f.user({ email: 'la@demo.test' });
    const o = await loginAs(ctx, 'la@demo.test');
    expect((await o.post('/api/reports').send({ targetType: 'MESSAGE', targetId: m.id, reason: 'x' })).status).toBe(404);
    const a = await loginAs(ctx, 'sv2@demo.test');
    expect((await a.post('/api/reports').send({ targetType: 'MESSAGE', targetId: m.id, reason: '' })).status).toBe(422);
    expect((await a.post('/api/reports').send({ targetType: 'MESSAGE', targetId: m.id, reason: 'a'.repeat(501) })).status).toBe(422);
    expect((await a.post('/api/reports').send({ targetType: 'BOGUS', targetId: m.id, reason: 'x' })).status).toBe(422);
    expect((await a.post('/api/reports').send({ targetType: 'MESSAGE', targetId: m.id, reason: 'a'.repeat(500) })).status).toBe(201);
    expect((await a.post('/api/reports').send({ targetType: 'MESSAGE', targetId: m.id, reason: 'lại' })).status).toBe(409);
    // người khác báo cùng tin vẫn được
    const b = await loginAs(ctx, 'sv3@demo.test');
    expect((await b.post('/api/reports').send({ targetType: 'MESSAGE', targetId: m.id, reason: 'cũng vậy' })).status).toBe(201);
    // LISTING chưa có module chợ → 404; USER, DOCUMENT, COMMENT dùng được
    expect((await a.post('/api/reports').send({ targetType: 'LISTING', targetId: NIL, reason: 'x' })).status).toBe(404);
    expect((await a.post('/api/reports').send({ targetType: 'USER', targetId: w.sv3.id, reason: 'quấy rối' })).status).toBe(201);
    expect((await a.post('/api/reports').send({ targetType: 'USER', targetId: w.sv2.id, reason: 'tự báo' })).status).toBe(422);
    void outsider;
  });

  it('báo cáo xong, hiển thị trong hàng đợi; Bỏ qua → DISMISSED và được báo lại sau khi đóng', async () => {
    const w = await world();
    const post = await ctx.prisma.post.create({ data: { authorId: w.sv1.id, topic: 'STUDY', body: 'nội dung bài' } });
    const a = await loginAs(ctx, 'sv2@demo.test');
    const rep = (await a.post('/api/reports').send({ targetType: 'POST', targetId: post.id, reason: 'Spam' })).body;
    const mod = await loginAs(ctx, 'mod@demo.test');
    const q = (await mod.get('/api/moderation/reports?status=OPEN')).body;
    expect(q.items).toHaveLength(1);
    expect(q.items[0]).toMatchObject({ id: rep.id, targetType: 'POST', reason: 'Spam', reporter: { name: 'Sinh Viên Hai' }, target: { summary: expect.stringContaining('nội dung bài'), authorName: 'Sinh Viên Một' } });
    const d = await mod.post(`/api/moderation/reports/${rep.id}/dismiss`).send({ note: 'Không vi phạm' });
    expect(d.status).toBe(200);
    const row = await ctx.prisma.report.findUniqueOrThrow({ where: { id: rep.id } });
    expect(row).toMatchObject({ status: 'DISMISSED', resolverId: w.mod.id, note: 'Không vi phạm' });
    expect((await mod.post(`/api/moderation/reports/${rep.id}/dismiss`).send({})).status).toBe(409);
    expect((await mod.get('/api/moderation/reports?status=OPEN')).body.items).toEqual([]);
    expect((await a.post('/api/reports').send({ targetType: 'POST', targetId: post.id, reason: 'lần hai' })).status).toBe(201);
  });

  it('MODERATOR ẩn tin nhắn: không còn trong listMessages và tìm kiếm, phát sự kiện', async () => {
    const w = await world();
    const m = await send(w.sv1.id, w.group.id, 'từkhoáđộc hại');
    await send(w.sv1.id, w.group.id, 'tin bình thường');
    const hidden: MessageHiddenEvent[] = [];
    const on = (e: MessageHiddenEvent) => hidden.push(e);
    ctx.app.get(EventEmitter2).on(CHAT_EVENTS.messageHidden, on);
    const a = await loginAs(ctx, 'sv2@demo.test');
    const rep = (await a.post('/api/reports').send({ targetType: 'MESSAGE', targetId: m.id, reason: 'xấu' })).body;
    const mod = await loginAs(ctx, 'mod@demo.test');
    expect((await mod.post(`/api/moderation/reports/${rep.id}/hide`).send({})).status).toBe(200);
    ctx.app.get(EventEmitter2).off(CHAT_EVENTS.messageHidden, on);
    expect(hidden).toEqual([{ conversationId: w.group.id, messageId: m.id }]);
    const list = (await a.get(`/api/conversations/${w.group.id}/messages`)).body.items as { body: string }[];
    expect(list.map((x) => x.body)).toEqual(['tin bình thường']);
    const found = await a.get('/api/search?q=' + encodeURIComponent('từkhoáđộc'));
    expect(JSON.stringify(found.body)).not.toContain('từkhoáđộc');
    expect(await audits('message.hide')).toHaveLength(1);
    // báo cáo tin đã ẩn: ngữ cảnh vẫn xem được
    expect((await mod.get(`/api/moderation/reports/${rep.id}/context`)).status).toBe(200);
  });

  it('MODERATOR ẩn bình luận và gỡ tài liệu từ báo cáo', async () => {
    const w = await world();
    const post = await ctx.prisma.post.create({ data: { authorId: w.sv1.id, topic: 'STUDY', body: 'p' } });
    const c = await ctx.prisma.comment.create({ data: { postId: post.id, authorId: w.sv1.id, body: 'bình luận xấu' } });
    const doc = await ctx.prisma.document.create({
      data: { courseId: w.section.courseId, sectionId: w.section.id, uploaderId: w.sv1.id, title: 'Tài liệu lậu', storageKey: 'k', mime: 'application/pdf', size: 3, visibility: 'SECTION' },
    });
    const a = await loginAs(ctx, 'sv2@demo.test');
    const rc = (await a.post('/api/reports').send({ targetType: 'COMMENT', targetId: c.id, reason: 'x' })).body;
    const rd = await a.post('/api/reports').send({ targetType: 'DOCUMENT', targetId: doc.id, reason: 'vi phạm bản quyền' });
    expect(rd.status).toBe(201);
    const mod = await loginAs(ctx, 'mod@demo.test');
    expect((await mod.post(`/api/moderation/reports/${rc.id}/hide`).send({})).status).toBe(200);
    expect((await mod.post(`/api/moderation/reports/${rd.body.id}/hide`).send({})).status).toBe(200);
    expect((await ctx.prisma.comment.findUniqueOrThrow({ where: { id: c.id } })).hiddenAt).not.toBeNull();
    expect((await ctx.prisma.document.findUniqueOrThrow({ where: { id: doc.id } })).removedAt).not.toBeNull();
    expect((await a.get(`/api/posts/${post.id}/comments`)).body.items).toEqual([]);
    expect(await audits('comment.hide')).toHaveLength(1);
    expect(await audits('document.remove')).toHaveLength(1);
  });

  it('bị hạn chế CHAT gửi tin → 403 RESTRICTED (cả nhóm lớp); hết hạn until → gửi được', async () => {
    const w = await world();
    const mod = await loginAs(ctx, 'mod@demo.test');
    const until = new Date(ctx.clock.now().getTime() + 2 * 3_600_000);
    expect((await mod.post('/api/moderation/restrictions').send({ userId: w.sv1.id, feature: 'CHAT', until: until.toISOString() })).status).toBe(201);
    const a = await loginAs(ctx, 'sv1@demo.test');
    const r = await a.post(`/api/conversations/${w.group.id}/messages`).send({ clientId: 'r1', body: 'xin chào' });
    expect(r.status).toBe(403);
    // 03:00Z + 2h = 05:00Z = 12:00 giờ VN
    expect(r.body).toEqual({ code: 'RESTRICTED', message: 'Tài khoản của bạn đang bị hạn chế nhắn tin đến 08/12/2026 12:00 giờ VN' });
    await expect(messages.sendMessage(w.sv1.id, { conversationId: w.group.id, clientId: 'r2', body: 'x' })).rejects.toMatchObject({ status: 403, code: 'RESTRICTED' });
    // chưa hạn chế POST: vẫn đăng bài được
    expect((await a.post('/api/posts').send({ topic: 'STUDY', body: 'vẫn đăng được' })).status).toBe(201);
    ctx.clock.advance(2 * 3_600_000 + 1000);
    expect((await a.post(`/api/conversations/${w.group.id}/messages`).send({ clientId: 'r3', body: 'hết hạn rồi' })).status).toBe(201);
  });

  it('bị hạn chế POST: đăng bài và bình luận → 403 RESTRICTED; hạn chế thông báo cho người bị hạn chế', async () => {
    const w = await world();
    const post = await ctx.prisma.post.create({ data: { authorId: w.sv2.id, topic: 'STUDY', body: 'p' } });
    const admin = await loginAs(ctx, 'admin@demo.test');
    const until = new Date(ctx.clock.now().getTime() + 3_600_000).toISOString();
    expect((await admin.post('/api/moderation/restrictions').send({ userId: w.sv1.id, feature: 'POST', until })).status).toBe(201);
    const a = await loginAs(ctx, 'sv1@demo.test');
    const r1 = await a.post('/api/posts').send({ topic: 'STUDY', body: 'x' });
    expect(r1.status).toBe(403);
    expect(r1.body.code).toBe('RESTRICTED');
    expect(r1.body.message).toContain('đăng bài');
    expect((await a.post(`/api/posts/${post.id}/comments`).send({ body: 'bl' })).status).toBe(403);
    const n = await ctx.prisma.notification.findMany({ where: { userId: w.sv1.id, type: 'user.restricted' } });
    expect(n).toHaveLength(1);
    // SELL: có hook cho Việc 11
    await restrictions.restrict(w.admin.id, w.sv1.id, { feature: 'SELL', until: new Date(ctx.clock.now().getTime() + 3_600_000) });
    await expect(safety.assertNotRestricted(w.sv1.id, 'SELL')).rejects.toMatchObject({ status: 403, code: 'RESTRICTED' });
    await expect(safety.assertNotRestricted(w.sv2.id, 'SELL')).resolves.toBeUndefined();
  });

  it('hạn chế: chỉ MOD/ADMIN; until phải ở tương lai (422); người dùng không tồn tại 404', async () => {
    const w = await world();
    const a = await loginAs(ctx, 'sv1@demo.test');
    const future = new Date(ctx.clock.now().getTime() + 3_600_000).toISOString();
    expect((await a.post('/api/moderation/restrictions').send({ userId: w.sv2.id, feature: 'CHAT', until: future })).status).toBe(403);
    const mod = await loginAs(ctx, 'mod@demo.test');
    const past = new Date(ctx.clock.now().getTime() - 1000).toISOString();
    expect((await mod.post('/api/moderation/restrictions').send({ userId: w.sv2.id, feature: 'CHAT', until: past })).status).toBe(422);
    expect((await mod.post('/api/moderation/restrictions').send({ userId: w.sv2.id, feature: 'XYZ', until: future })).status).toBe(422);
    expect((await mod.post('/api/moderation/restrictions').send({ userId: w.sv2.id, feature: 'CHAT', until: 'không phải ngày' })).status).toBe(422);
    expect((await mod.post('/api/moderation/restrictions').send({ userId: NIL, feature: 'CHAT', until: future })).status).toBe(404);
  });

  it('hạn chế người bị báo cáo từ hàng đợi (Hạn chế) → resolve báo cáo', async () => {
    const w = await world();
    const post = await ctx.prisma.post.create({ data: { authorId: w.sv1.id, topic: 'STUDY', body: 'p' } });
    const a = await loginAs(ctx, 'sv2@demo.test');
    const rep = (await a.post('/api/reports').send({ targetType: 'POST', targetId: post.id, reason: 'x' })).body;
    const mod = await loginAs(ctx, 'mod@demo.test');
    const until = new Date(ctx.clock.now().getTime() + 86_400_000).toISOString();
    expect((await mod.post(`/api/moderation/reports/${rep.id}/restrict`).send({ feature: 'POST', until })).status).toBe(200);
    expect(await ctx.prisma.restriction.count({ where: { userId: w.sv1.id, feature: 'POST' } })).toBe(1);
    expect((await ctx.prisma.report.findUniqueOrThrow({ where: { id: rep.id } })).status).toBe('RESOLVED');
  });

  it('weeklyActiveUsers đếm user có yêu cầu xác thực trong tuần ISO hiện tại (Redis active:<tuần>)', async () => {
    await world();
    const a = await loginAs(ctx, 'sv1@demo.test');
    const b = await loginAs(ctx, 'sv2@demo.test');
    await a.get('/api/me');
    await a.get('/api/me');
    await b.get('/api/me');
    const admin = await loginAs(ctx, 'admin@demo.test');
    const stats = await admin.get('/api/admin/stats');
    expect(stats.status).toBe(200);
    expect(stats.body).toEqual({ weeklyActiveUsers: 3, sections: 1, pendingReports: 0 });
    const redis = ctx.app.get(RedisService).client;
    const keys = await redis.keys('active:*');
    expect(keys).toEqual(['active:2026-W50']);
    // tuần ISO kế tiếp: chỉ ai có yêu cầu mới được tính
    ctx.clock.advance(8 * 86_400_000);
    await a.get('/api/me');
    expect((await admin.get('/api/admin/stats')).body.weeklyActiveUsers).toBe(2);
    // tuần cũ vẫn có TTL (15 ngày)
    const ttl = await redis.ttl('active:2026-W50');
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(15 * 86_400);
  });

  it('thống kê: pendingReports đếm báo cáo OPEN; sections đếm lớp chưa lưu trữ', async () => {
    const w = await world();
    await f.section({ lecturerId: w.gv.id, status: 'ARCHIVED' });
    const post = await ctx.prisma.post.create({ data: { authorId: w.sv1.id, topic: 'STUDY', body: 'p' } });
    const a = await loginAs(ctx, 'sv2@demo.test');
    await a.post('/api/reports').send({ targetType: 'POST', targetId: post.id, reason: 'x' });
    const admin = await loginAs(ctx, 'admin@demo.test');
    expect((await admin.get('/api/admin/stats')).body).toMatchObject({ sections: 1, pendingReports: 1 });
  });

  it('quản trị: duyệt tài khoản PENDING, đổi vai trò, nhật ký phân trang; không phải ADMIN → 403', async () => {
    const w = await world();
    const pending = await f.user({ email: 'moi@demo.test', name: 'Người Mới', status: 'PENDING' });
    const sv = await loginAs(ctx, 'sv1@demo.test');
    for (const p of ['/api/admin/stats', '/api/admin/audit', '/api/admin/pending-users']) expect((await sv.get(p)).status).toBe(403);
    expect((await sv.post(`/api/admin/users/${pending.id}/approve`)).status).toBe(403);
    const mod = await loginAs(ctx, 'mod@demo.test');
    expect((await mod.get('/api/admin/stats')).status).toBe(403);

    const admin = await loginAs(ctx, 'admin@demo.test');
    const list = await admin.get('/api/admin/pending-users');
    expect(list.body.items).toEqual([expect.objectContaining({ id: pending.id, name: 'Người Mới', email: 'moi@demo.test' })]);
    expect((await admin.post(`/api/admin/users/${pending.id}/approve`)).status).toBe(200);
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: pending.id } })).status).toBe('ACTIVE');
    expect((await admin.post(`/api/admin/users/${pending.id}/approve`)).status).toBe(409);
    expect((await admin.post(`/api/admin/users/${NIL}/approve`)).status).toBe(404);
    expect(await audits('user.approve')).toHaveLength(1);
    expect((await admin.get('/api/admin/pending-users')).body.items).toEqual([]);

    // đổi vai trò
    expect((await admin.patch(`/api/admin/users/${w.sv1.id}/role`).send({ role: 'ROOT' })).status).toBe(422);
    expect((await admin.patch(`/api/admin/users/${w.sv1.id}/role`).send({ role: 'MODERATOR' })).status).toBe(200);
    expect((await admin.patch(`/api/admin/users/${w.admin.id}/role`).send({ role: 'STUDENT' })).status).toBe(403);
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: w.admin.id } })).role).toBe('ADMIN');
    // vai trò có hiệu lực ngay trong phiên đang mở
    expect((await sv.get('/api/moderation/reports')).status).toBe(200);

    // nhật ký: mới nhất trước, phân trang bằng cursor
    await safety.audit(w.admin.id, 'x.test', 'Thing', '1');
    await safety.audit(w.admin.id, 'x.test', 'Thing', '2', { k: 1 });
    const p1 = (await admin.get('/api/admin/audit?limit=2')).body;
    expect(p1.items).toHaveLength(2);
    expect(p1.items[0]).toMatchObject({ action: 'x.test', targetId: '2', meta: { k: 1 }, actor: { name: 'Quản Trị' } });
    expect(p1.nextCursor).toEqual(expect.any(String));
    const p2 = (await admin.get(`/api/admin/audit?limit=2&cursor=${p1.nextCursor}`)).body;
    const all = [...p1.items, ...p2.items].map((x: { id: string }) => x.id);
    expect(new Set(all).size).toBe(all.length);
    expect(p2.items.length).toBeGreaterThan(0);
  });

  it('tìm người để đổi vai trò (ADMIN)', async () => {
    await world();
    const admin = await loginAs(ctx, 'admin@demo.test');
    const r = await admin.get('/api/admin/users?q=' + encodeURIComponent('sinh vien mot'));
    expect(r.status).toBe(200);
    expect(r.body.items.map((u: { name: string }) => u.name)).toEqual(['Sinh Viên Một']);
    expect(r.body.items[0].role).toBe('STUDENT');
  });

  it('socket: bị hạn chế CHAT → ack RESTRICTED; ẩn tin → phòng nhận message:updated', async () => {
    const w = await world();
    const sv1 = await loginAs(ctx, 'sv1@demo.test');
    const sv2 = await loginAs(ctx, 'sv2@demo.test');
    const s1 = await socketAs(ctx, sv1);
    const s2 = await socketAs(ctx, sv2);
    try {
      await Promise.all([s1, s2].map((s) => new Promise<void>((res, rej) => { s.once('connect', () => res()); s.once('connect_error', rej); })));
      const m = await send(w.sv2.id, w.group.id, 'sẽ bị ẩn');
      const updated = new Promise<unknown>((resolve, reject) => {
        s1.once(SOCKET_EVENTS.serverToClient.messageUpdated, resolve);
        setTimeout(() => reject(new Error('không nhận được message:updated')), 3000);
      });
      const rep = (await sv1.post('/api/reports').send({ targetType: 'MESSAGE', targetId: m.id, reason: 'x' })).body;
      await (await loginAs(ctx, 'mod@demo.test')).post(`/api/moderation/reports/${rep.id}/hide`).send({});
      expect(await updated).toEqual({ id: m.id, conversationId: w.group.id, hidden: true });

      await restrictions.restrict(w.admin.id, w.sv1.id, { feature: 'CHAT', until: new Date(ctx.clock.now().getTime() + 3_600_000) });
      const ack = await s1.timeout(5000).emitWithAck(SOCKET_EVENTS.clientToServer.messageSend, { conversationId: w.group.id, clientId: 'sk1', body: 'x' });
      expect(ack).toMatchObject({ ok: false, code: 'RESTRICTED' });
    } finally {
      s1.close();
      s2.close();
    }
  });

  it('MODERATOR xóa bài qua DELETE /api/posts/:id → AuditLog post.hide; tác giả tự xóa thì không', async () => {
    const w = await world();
    const p1 = await ctx.prisma.post.create({ data: { authorId: w.sv1.id, topic: 'STUDY', body: 'a' } });
    const p2 = await ctx.prisma.post.create({ data: { authorId: w.sv1.id, topic: 'STUDY', body: 'b' } });
    const mod = await loginAs(ctx, 'mod@demo.test');
    expect((await mod.delete(`/api/posts/${p1.id}`)).status).toBe(200);
    expect(await audits('post.hide')).toEqual([expect.objectContaining({ actorId: w.mod.id, targetId: p1.id })]);
    expect((await (await loginAs(ctx, 'sv1@demo.test')).delete(`/api/posts/${p2.id}`)).status).toBe(200);
    expect(await audits('post.hide')).toHaveLength(1);
  });

  it('tệp đính kèm của tin bị ẩn → 404 cho cả thành viên và người gửi', async () => {
    const w = await world();
    const m = await send(w.sv1.id, w.group.id, 'có tệp');
    const att = await ctx.prisma.attachment.create({ data: { messageId: m.id, uploaderId: w.sv1.id, storageKey: 'k', name: 'a.pdf', mime: 'application/pdf', size: 3 } });
    const member = await loginAs(ctx, 'sv2@demo.test');
    const sender = await loginAs(ctx, 'sv1@demo.test');
    expect((await member.get(`/api/attachments/${att.id}/url`)).status).toBe(200);
    await messageActions.hideMessage(m.id);
    expect((await member.get(`/api/attachments/${att.id}/content`)).status).toBe(404);
    expect((await sender.get(`/api/attachments/${att.id}/content`)).status).toBe(404);
    expect((await member.get(`/api/attachments/${att.id}/url`)).status).toBe(404);
  });

  it('hạn chế theo durationHours tính từ giờ máy chủ; until tuyệt đối vẫn dùng được; thời hạn lạ → 422', async () => {
    const w = await world();
    const mod = await loginAs(ctx, 'mod@demo.test');
    expect((await mod.post('/api/moderation/restrictions').send({ userId: w.sv1.id, feature: 'CHAT', durationHours: 5 })).status).toBe(422);
    expect((await mod.post('/api/moderation/restrictions').send({ userId: w.sv1.id, feature: 'CHAT', durationHours: 72 })).status).toBe(201);
    const r = await ctx.prisma.restriction.findFirstOrThrow({ where: { userId: w.sv1.id } });
    expect(r.until.toISOString()).toBe(new Date(ctx.clock.now().getTime() + 72 * 3_600_000).toISOString());
    const until = new Date(ctx.clock.now().getTime() + 3_600_000).toISOString();
    expect((await mod.post('/api/moderation/restrictions').send({ userId: w.sv1.id, feature: 'POST', until })).status).toBe(201);
    expect((await mod.post('/api/moderation/restrictions').send({ userId: w.sv1.id, feature: 'POST' })).status).toBe(422);
  });

  it('hai điều hành viên cùng ẩn một báo cáo: một thắng, một 409, chỉ một AuditLog post.hide', async () => {
    const w = await world();
    const post = await ctx.prisma.post.create({ data: { authorId: w.sv1.id, topic: 'STUDY', body: 'p' } });
    const rep = (await (await loginAs(ctx, 'sv2@demo.test')).post('/api/reports').send({ targetType: 'POST', targetId: post.id, reason: 'x' })).body;
    const [a, b] = [await loginAs(ctx, 'mod@demo.test'), await loginAs(ctx, 'admin@demo.test')];
    const res = await Promise.all([a, b].map((ag) => ag.post(`/api/moderation/reports/${rep.id}/hide`).send({})));
    expect(res.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await audits('post.hide')).toHaveLength(1);
  });
});
