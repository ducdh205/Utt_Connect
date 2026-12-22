import { EventEmitter2 } from '@nestjs/event-emitter';
import { CHAT_EVENTS, type ChatMemberRemovedEvent, type ChatMessageCreatedEvent, type MessageDto } from '@utt/shared';
import { StorageService } from '../src/config/storage.service';
import { ChatAccessService } from '../src/services/chat/chat-access.service';
import { ConversationsService } from '../src/services/chat/conversations.service';
import { MembershipService } from '../src/services/chat/membership.service';
import { MessagesService } from '../src/services/chat/messages.service';
import { ReadReceiptsService } from '../src/services/chat/read-receipts.service';
import { AppError } from '../src/utils/errors';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

const NIL = '00000000-0000-4000-8000-000000000000';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('chat: hội thoại, gửi tin, thành viên', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let messages: MessagesService;
  let access: ChatAccessService;
  let conversations: ConversationsService;
  let receipts: ReadReceiptsService;
  let membership: MembershipService;
  let events: EventEmitter2;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
    messages = ctx.app.get(MessagesService);
    access = ctx.app.get(ChatAccessService);
    conversations = ctx.app.get(ConversationsService);
    receipts = ctx.app.get(ReadReceiptsService);
    membership = ctx.app.get(MembershipService);
    events = ctx.app.get(EventEmitter2);
  });
  afterAll(() => ctx.close());
  beforeEach(() => resetDb(ctx.prisma));

  async function setup() {
    const lecturer = await f.user({ role: 'LECTURER', email: 'gv@demo.test', name: 'Giảng Viên A' });
    const sv1 = await f.user({ email: 'sv1@demo.test', name: 'Sinh Viên Một' });
    const sv2 = await f.user({ email: 'sv2@demo.test', name: 'Sinh Viên Hai' });
    const stranger = await f.user({ email: 'la@demo.test', name: 'Người Lạ' });
    const section = await f.section({ lecturerId: lecturer.id });
    await f.enroll(sv1.id, section.id);
    await f.enroll(sv2.id, section.id);
    await membership.syncSectionMembers(section.id);
    const conv = await ctx.prisma.conversation.findFirstOrThrow({ where: { sectionId: section.id, type: 'SECTION' } });
    return { lecturer, sv1, sv2, stranger, section, conv };
  }

  it('gửi hai lần cùng clientId → một Message, cùng id, chỉ phát sự kiện một lần', async () => {
    const { sv1, conv } = await setup();
    const created: ChatMessageCreatedEvent[] = [];
    const on = (e: ChatMessageCreatedEvent) => created.push(e);
    events.on(CHAT_EVENTS.messageCreated, on);
    try {
      const a = await messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: 'c-1', body: 'xin chào' });
      const b = await messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: 'c-1', body: 'xin chào' });
      expect(b.id).toBe(a.id);
      expect(await ctx.prisma.message.count()).toBe(1);
      expect(created).toHaveLength(1);
      expect(created[0].message.id).toBe(a.id);

      const agent = await loginAs(ctx, 'sv1@demo.test');
      const r1 = await agent.post(`/api/conversations/${conv.id}/messages`).send({ clientId: 'c-2', body: 'hai' });
      const r2 = await agent.post(`/api/conversations/${conv.id}/messages`).send({ clientId: 'c-2', body: 'hai' });
      expect(r1.status).toBe(201);
      expect(r2.body.id).toBe(r1.body.id);
      expect(r1.body).toMatchObject({
        conversationId: conv.id,
        clientId: 'c-2',
        body: 'hai',
        replyToId: null,
        pinnedAt: null,
        attachments: [],
      });
      expect(r1.body.sender).toEqual({ id: sv1.id, name: 'Sinh Viên Một', avatarUrl: null });
    } finally {
      events.off(CHAT_EVENTS.messageCreated, on);
    }
  });

  it('gửi song song cùng clientId → vẫn một Message', async () => {
    const { sv1, conv } = await setup();
    const rs = await Promise.all(
      [1, 2, 3, 4].map(() => messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: 'dup', body: 'x' })),
    );
    expect(new Set(rs.map((m) => m.id)).size).toBe(1);
    expect(await ctx.prisma.message.count()).toBe(1);
  });

  it('áp dụng danh sách (roster.applied) → mỗi lớp có 1 SECTION + 1 ANNOUNCEMENT, thành viên đúng, đồng bộ lại không nhân đôi', async () => {
    const lecturer = await f.user({ role: 'LECTURER' });
    const a = await f.user();
    const b = await f.user();
    const gone = await f.user();
    const s1 = await f.section({ lecturerId: lecturer.id });
    const s2 = await f.section({ lecturerId: lecturer.id });
    await f.enroll(a.id, s1.id);
    await f.enroll(b.id, s1.id);
    await f.enroll(gone.id, s1.id, { status: 'WITHDRAWN' });
    await f.enroll(b.id, s2.id);

    await events.emitAsync('roster.applied', { importId: 'x', sectionIds: [s1.id, s2.id], removed: [] });
    await events.emitAsync('roster.applied', { importId: 'x', sectionIds: [s1.id, s2.id], removed: [] });

    for (const [section, expected] of [
      [s1, [lecturer.id, a.id, b.id]],
      [s2, [lecturer.id, b.id]],
    ] as const) {
      const convs = await ctx.prisma.conversation.findMany({ where: { sectionId: section.id }, include: { members: true } });
      expect(convs.map((c) => c.type).sort()).toEqual(['ANNOUNCEMENT', 'SECTION']);
      for (const c of convs) {
        expect(c.members.filter((m) => !m.leftAt).map((m) => m.userId).sort()).toEqual([...expected].sort());
        expect(c.members).toHaveLength(expected.length);
      }
    }
  });

  it('SV bị rút → leftAt có giá trị, phát chat.member.removed; gửi tin → 403; GET messages → 403', async () => {
    const { sv1, sv2, section, conv } = await setup();
    await messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: 'a', body: 'trước khi rút' });
    await ctx.prisma.enrollment.updateMany({ where: { userId: sv1.id }, data: { status: 'WITHDRAWN' } });

    const removed: ChatMemberRemovedEvent[] = [];
    const on = (e: ChatMemberRemovedEvent) => removed.push(e);
    events.on(CHAT_EVENTS.memberRemoved, on);
    let result;
    try {
      result = await membership.syncSectionMembers(section.id);
    } finally {
      events.off(CHAT_EVENTS.memberRemoved, on);
    }
    expect(result).toEqual({ added: [], removed: [sv1.id] });
    const rows = await ctx.prisma.conversationMember.findMany({ where: { userId: sv1.id } });
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.leftAt instanceof Date)).toBe(true);
    expect(removed.map((r) => r.userId)).toEqual([sv1.id, sv1.id]);
    expect(removed.map((r) => r.conversationId).sort()).toEqual(rows.map((r) => r.conversationId).sort());

    await expect(access.assertCanPost(sv1.id, conv.id)).rejects.toMatchObject({ status: 403 });
    const agent = await loginAs(ctx, 'sv1@demo.test');
    expect((await agent.post(`/api/conversations/${conv.id}/messages`).send({ clientId: 'b', body: 'x' })).status).toBe(403);
    expect((await agent.get(`/api/conversations/${conv.id}/messages`)).status).toBe(403);
    expect((await agent.get('/api/conversations')).body.items).toEqual([]);
    // Người còn lại vẫn đọc được.
    const other = await loginAs(ctx, 'sv2@demo.test');
    expect((await other.get(`/api/conversations/${conv.id}/messages`)).status).toBe(200);
    await access.assertCanPost(sv2.id, conv.id);

    // Vào lại lớp → vào lại hội thoại.
    await ctx.prisma.enrollment.updateMany({ where: { userId: sv1.id }, data: { status: 'ACTIVE' } });
    expect((await membership.syncSectionMembers(section.id)).added).toEqual([sv1.id]);
    await access.assertCanPost(sv1.id, conv.id);
  });

  it('NOBODY: người lạ mở chat riêng → 403; CLASSMATES cùng lớp được; bypassPolicy qua được', async () => {
    const { sv1, sv2, stranger } = await setup();
    await ctx.prisma.user.update({ where: { id: sv1.id }, data: { messagePolicy: 'NOBODY' } });
    const agent = await loginAs(ctx, 'la@demo.test');
    const denied = await agent.post('/api/conversations/direct').send({ userId: sv1.id });
    expect(denied.status).toBe(403);
    await expect(conversations.openDirect(stranger.id, sv1.id, {})).rejects.toBeInstanceOf(AppError);

    const bypass = await conversations.openDirect(stranger.id, sv1.id, { bypassPolicy: true });
    expect(bypass.type).toBe('DIRECT');

    await ctx.prisma.user.update({ where: { id: sv2.id }, data: { messagePolicy: 'CLASSMATES' } });
    expect((await agent.post('/api/conversations/direct').send({ userId: sv2.id })).status).toBe(403);
    const ok = await (await loginAs(ctx, 'sv1@demo.test')).post('/api/conversations/direct').send({ userId: sv2.id });
    expect(ok.status).toBe(200);
  });

  it('mở chat riêng: mở lại trả cùng hội thoại (hai chiều), không tự nhắn mình, người kia phải tồn tại và ACTIVE', async () => {
    const { sv1, sv2 } = await setup();
    const pending = await f.user({ status: 'PENDING' });
    const a = await conversations.openDirect(sv1.id, sv2.id, {});
    const [b, c] = await Promise.all([conversations.openDirect(sv2.id, sv1.id, {}), conversations.openDirect(sv1.id, sv2.id, {})]);
    expect(b.id).toBe(a.id);
    expect(c.id).toBe(a.id);
    expect(a.peer).toEqual({ id: sv2.id, name: 'Sinh Viên Hai', avatarUrl: null });
    expect(b.peer).toEqual({ id: sv1.id, name: 'Sinh Viên Một', avatarUrl: null });
    expect(await ctx.prisma.conversation.count({ where: { type: 'DIRECT' } })).toBe(1);
    await expect(conversations.openDirect(sv1.id, sv1.id, {})).rejects.toMatchObject({ status: 422 });
    await expect(conversations.openDirect(sv1.id, pending.id, {})).rejects.toMatchObject({ status: 404 });
    await expect(conversations.openDirect(sv1.id, NIL, {})).rejects.toMatchObject({ status: 404 });
  });

  it('after=<id> trả đúng các tin sau, theo thứ tự tăng dần; không after thì mới nhất trước và phân trang', async () => {
    const { sv1, conv } = await setup();
    const sent: MessageDto[] = [];
    for (let i = 0; i < 5; i++) {
      sent.push(await messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: `m${i}`, body: `tin ${i}` }));
      await sleep(5);
    }
    const agent = await loginAs(ctx, 'sv1@demo.test');
    const after = await agent.get(`/api/conversations/${conv.id}/messages?after=${sent[1].id}`);
    expect(after.status).toBe(200);
    // Khoảng gối 5 giây: gồm cả tin cũ hơn mốc (client tự khử trùng), trừ chính tin mốc.
    expect(after.body.items.map((m: MessageDto) => m.body)).toEqual(['tin 0', 'tin 2', 'tin 3', 'tin 4']);
    expect(after.body.nextCursor).toBeNull();

    const afterLast = await agent.get(`/api/conversations/${conv.id}/messages?after=${sent[4].id}`);
    expect(afterLast.body.items.map((m: MessageDto) => m.body)).toEqual(['tin 0', 'tin 1', 'tin 2', 'tin 3']);

    const small = await agent.get(`/api/conversations/${conv.id}/messages?after=${sent[0].id}&limit=2`);
    expect(small.body.items.map((m: MessageDto) => m.body)).toEqual(['tin 1', 'tin 2']);
    expect(small.body.nextCursor).toEqual(expect.any(String));
    expect(small.body.nextCursor).not.toBe(sent[2].id);
    // Trang tiếp theo từ cursor mờ: không có gối, chỉ tin sau vị trí đó.
    const cont = await agent.get(`/api/conversations/${conv.id}/messages?after=${small.body.nextCursor}&limit=2`);
    expect(cont.body.items.map((m: MessageDto) => m.body)).toEqual(['tin 3', 'tin 4']);
    expect(cont.body.nextCursor).toBeNull();

    const p1 = await agent.get(`/api/conversations/${conv.id}/messages?limit=2`);
    expect(p1.body.items.map((m: MessageDto) => m.body)).toEqual(['tin 4', 'tin 3']);
    expect(p1.body.nextCursor).toBeTruthy();
    const p2 = await agent.get(`/api/conversations/${conv.id}/messages?limit=2&cursor=${p1.body.nextCursor}`);
    expect(p2.body.items.map((m: MessageDto) => m.body)).toEqual(['tin 2', 'tin 1']);
    const p3 = await agent.get(`/api/conversations/${conv.id}/messages?limit=2&cursor=${p2.body.nextCursor}`);
    expect(p3.body.items.map((m: MessageDto) => m.body)).toEqual(['tin 0']);
    expect(p3.body.nextCursor).toBeNull();

    const bad = await agent.get(`/api/conversations/${conv.id}/messages?after=${NIL}`);
    expect(bad.status).toBe(404);
  });

  it('after= có khoảng gối: tin createdAt sớm hơn mốc 1 giây mà client chưa thấy vẫn được trả; quá 5 giây thì không', async () => {
    const { sv1, conv } = await setup();
    const anchor = await messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: 'anchor', body: 'mốc' });
    const t = new Date(anchor.createdAt).getTime();
    const mk = (clientId: string, offset: number) =>
      ctx.prisma.message.create({ data: { conversationId: conv.id, senderId: sv1.id, clientId, body: clientId, createdAt: new Date(t + offset) } });
    await mk('late-commit', -1000);
    await mk('too-old', -6000);
    await mk('later', 2000);
    const agent = await loginAs(ctx, 'sv1@demo.test');
    const res = await agent.get(`/api/conversations/${conv.id}/messages?after=${anchor.id}`);
    expect(res.body.items.map((m: MessageDto) => m.body)).toEqual(['late-commit', 'later']);
  });

  it('after= tiến đều khi nhiều tin nằm trong khoảng gối: ceil(mới/limit)+1 yêu cầu, đủ mọi id, trang tiếp không có gối', async () => {
    const { sv1, conv } = await setup();
    const limit = 5;
    const anchor = await messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: 'anchor', body: 'mốc' });
    const t = new Date(anchor.createdAt).getTime();
    const mk = async (i: number, offset: number) =>
      (await ctx.prisma.message.create({ data: { conversationId: conv.id, senderId: sv1.id, clientId: `b${i}`, body: `b${i}`, createdAt: new Date(t + offset) } })).id;
    const older: string[] = [];
    const newer: string[] = [];
    for (let i = 0; i < 3 * limit; i++) older.push(await mk(i, -4000 + i * 10));
    for (let i = 0; i < 3 * limit; i++) newer.push(await mk(100 + i, 100 + i * 10));
    const tooOld = await mk(999, -6000);

    const agent = await loginAs(ctx, 'sv1@demo.test');
    const seen: string[] = [];
    let after: string | null = anchor.id;
    let requests = 0;
    let firstPage: MessageDto[] = [];
    while (after) {
      requests++;
      expect(requests).toBeLessThanOrEqual(Math.ceil(newer.length / limit) + 1);
      const res: { body: { items: MessageDto[]; nextCursor: string | null } } = await agent.get(
        `/api/conversations/${conv.id}/messages?limit=${limit}&after=${after}`,
      );
      if (requests === 1) firstPage = res.body.items;
      else expect(res.body.items.every((m) => newer.includes(m.id))).toBe(true); // trang tiếp theo không có hàng gối
      seen.push(...res.body.items.map((m) => m.id));
      after = res.body.nextCursor;
    }
    expect(requests).toBe(Math.ceil(newer.length / limit));
    // Tiền tố gối (không tính vào limit) + limit tin mới ở trang đầu.
    expect(firstPage).toHaveLength(older.length + limit);
    expect(firstPage.slice(0, older.length).map((m) => m.id)).toEqual(older);
    expect(seen).toEqual([...older, ...newer]);
    expect(seen).not.toContain(tooOld);
    expect(seen[seen.length - 1]).toBe(newer[newer.length - 1]);
  });

  it('cùng clientId nhưng hội thoại khác → 409 CLIENT_ID_CONFLICT', async () => {
    // Giảng viên là người duy nhất đăng được ở ANNOUNCEMENT (Việc 5), nên dùng giảng viên gửi ở hai hội thoại.
    const { lecturer, conv, section } = await setup();
    const ann = await ctx.prisma.conversation.findFirstOrThrow({ where: { sectionId: section.id, type: 'ANNOUNCEMENT' } });
    await messages.sendMessage(lecturer.id, { conversationId: conv.id, clientId: 'same', body: 'a' });
    await expect(messages.sendMessage(lecturer.id, { conversationId: ann.id, clientId: 'same', body: 'b' })).rejects.toMatchObject({
      status: 409,
      code: 'CLIENT_ID_CONFLICT',
      message: 'Mã tin nhắn đã được dùng ở hội thoại khác',
    });
    expect(await ctx.prisma.message.count()).toBe(1);
  });

  it('hai lần đồng bộ chạy song song ngay sau khi sinh viên rút → leftAt vẫn được đặt', async () => {
    const { sv1, section } = await setup();
    for (let i = 0; i < 5; i++) {
      await ctx.prisma.enrollment.updateMany({ where: { userId: sv1.id }, data: { status: 'ACTIVE' } });
      await membership.syncSectionMembers(section.id);
      await ctx.prisma.enrollment.updateMany({ where: { userId: sv1.id }, data: { status: 'WITHDRAWN' } });
      await Promise.all([membership.syncSectionMembers(section.id), membership.syncSectionMembers(section.id), membership.syncSectionMembers(section.id)]);
      const rows = await ctx.prisma.conversationMember.findMany({ where: { userId: sv1.id } });
      expect(rows).toHaveLength(2);
      expect(rows.every((r) => r.leftAt)).toBe(true);
    }
  });

  it('danh sách hội thoại: tin cuối, chưa đọc, sắp theo hoạt động mới nhất; có phân trang', async () => {
    const { sv1, sv2, conv } = await setup();
    const direct = await conversations.openDirect(sv1.id, sv2.id, {});
    await messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: 'a', body: 'ở lớp' });
    await sleep(5);
    const m2 = await messages.sendMessage(sv1.id, { conversationId: direct.id, clientId: 'b', body: 'riêng' });

    const agent = await loginAs(ctx, 'sv2@demo.test');
    const res = await agent.get('/api/conversations');
    expect(res.status).toBe(200);
    expect(res.body.nextCursor).toBeNull();
    const items = res.body.items as { type: string; unreadCount: number; lastMessage: MessageDto | null; title: string }[];
    expect(items.map((c) => c.type)).toEqual(['DIRECT', 'SECTION', 'ANNOUNCEMENT']);
    expect(items[0]).toMatchObject({ unreadCount: 1, title: 'Sinh Viên Một' });
    expect(items[0].lastMessage?.id).toBe(m2.id);
    expect(items[1].unreadCount).toBe(1);
    expect(items[2].lastMessage).toBeNull();

    await receipts.markRead(sv2.id, direct.id, m2.id);
    expect((await agent.get('/api/conversations')).body.items[0].unreadCount).toBe(0);
    // Tin của chính mình không tính là chưa đọc.
    expect((await (await loginAs(ctx, 'sv1@demo.test')).get('/api/conversations')).body.items[0].unreadCount).toBe(0);

    const limited = await agent.get('/api/conversations?limit=2');
    expect(limited.body.items).toHaveLength(2);
    expect(limited.body.nextCursor).toBeTruthy();
    const rest = await agent.get(`/api/conversations?limit=2&cursor=${limited.body.nextCursor}`);
    expect(rest.body.items.map((c: { type: string }) => c.type)).toEqual(['ANNOUNCEMENT']);
  });

  it('trả lời tin: replyToId phải cùng hội thoại; nội dung rỗng hoặc clientId rỗng → 422', async () => {
    const { sv1, lecturer, conv, section } = await setup();
    const m = await messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: 'a', body: 'gốc' });
    const reply = await messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: 'b', body: 'trả lời', replyToId: m.id });
    expect(reply.replyToId).toBe(m.id);
    const ann = await ctx.prisma.conversation.findFirstOrThrow({ where: { sectionId: section.id, type: 'ANNOUNCEMENT' } });
    await expect(messages.sendMessage(lecturer.id, { conversationId: ann.id, clientId: 'c', body: 'x', replyToId: m.id })).rejects.toMatchObject({
      status: 422,
    });
    await expect(messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: 'd', body: '   ' })).rejects.toMatchObject({ status: 422 });
    await expect(messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: '', body: 'x' })).rejects.toMatchObject({ status: 422 });
  });

  describe('tệp đính kèm', () => {
    const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    type Agent = Awaited<ReturnType<typeof loginAs>>;
    const upload = (agent: Agent, buf: Buffer, name: string, mime = 'application/octet-stream') =>
      agent.post('/api/uploads').attach('file', buf, { filename: name, contentType: mime });
    const download = (agent: Agent, id: string) =>
      agent
        .get(`/api/attachments/${id}/content`)
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        });

    it('tải lên trả {id,name,mime,size}; mime theo nội dung, tên tiếng Việt giữ nguyên', async () => {
      await setup();
      const agent = await loginAs(ctx, 'sv1@demo.test');
      const res = await upload(agent, PNG, 'ảnh đẹp.txt', 'text/plain');
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ id: expect.any(String), name: 'ảnh đẹp.txt', mime: 'image/png', size: PNG.length });
      expect((await agent.post('/api/uploads')).status).toBe(422);
      expect((await ctx.http().post('/api/uploads').attach('file', PNG, 'a.png')).status).toBe(401);
    });

    it('51 MB → 422 {code:FILE_TOO_LARGE, message tiếng Việt}', async () => {
      await setup();
      const agent = await loginAs(ctx, 'sv1@demo.test');
      const res = await upload(agent, Buffer.alloc(51 * 1024 * 1024, 1), 'lon.bin');
      expect(res.status).toBe(422);
      expect(res.body).toEqual({ code: 'FILE_TOO_LARGE', message: 'Tệp vượt quá 50 MB' });
      expect(await ctx.prisma.attachment.count()).toBe(0);
    });

    it('đính kèm vào tin; tệp của người khác hoặc không tồn tại → 403; đã gắn vào tin khác → 422', async () => {
      const { sv1, conv } = await setup();
      const a1 = await loginAs(ctx, 'sv1@demo.test');
      const a2 = await loginAs(ctx, 'sv2@demo.test');
      const mine = (await upload(a1, PNG, 'a.png')).body;
      const theirs = (await upload(a2, PNG, 'b.png')).body;

      await expect(
        messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: 'x', body: 'hi', attachmentIds: [theirs.id] }),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: 'x', body: 'hi', attachmentIds: [NIL] }),
      ).rejects.toMatchObject({ status: 403 });
      expect(await ctx.prisma.message.count()).toBe(0);

      const ok = await messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: 'y', body: '', attachmentIds: [mine.id] });
      expect(ok.attachments).toEqual([{ id: mine.id, name: 'a.png', mime: 'image/png', size: PNG.length }]);

      await expect(
        messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: 'z', body: 'lại', attachmentIds: [mine.id] }),
      ).rejects.toMatchObject({ status: 422 });
    });

    it('tải xuống: thành viên 200 đúng byte; người ngoài 403; người tải (chưa gửi) được; /url trả đường dẫn nội bộ', async () => {
      const { sv1, conv } = await setup();
      const a1 = await loginAs(ctx, 'sv1@demo.test');
      const outsider = await loginAs(ctx, 'la@demo.test');
      const member = await loginAs(ctx, 'sv2@demo.test');
      const bytes = Buffer.concat([PNG, Buffer.from('nội dung nhị phân', 'utf8')]);
      const img = (await upload(a1, bytes, 'ảnh.png')).body;
      const doc = (await upload(a1, Buffer.from('%PDF-1.4 abc'), 'Báo cáo.pdf')).body;

      // Chưa gửi: chỉ người tải.
      expect((await download(a1, img.id)).status).toBe(200);
      expect((await download(member, img.id)).status).toBe(403);

      await messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: 'q', body: '', attachmentIds: [img.id, doc.id] });

      const ri = await download(member, img.id);
      expect(ri.status).toBe(200);
      expect(Buffer.compare(ri.body as Buffer, bytes)).toBe(0);
      expect(ri.headers['content-type']).toBe('image/png');
      expect(ri.headers['content-disposition']).toMatch(/^inline; filename="[^"]*"; filename\*=UTF-8''%E1%BA%A3nh\.png$/);

      const rd = await download(member, doc.id);
      expect(rd.status).toBe(200);
      expect(rd.headers['content-type']).toBe('application/pdf');
      expect(rd.headers['content-disposition']).toMatch(/^attachment; /);
      expect(rd.headers['content-disposition']).toContain("filename*=UTF-8''B%C3%A1o%20c%C3%A1o.pdf");

      expect((await outsider.get(`/api/attachments/${img.id}/content`)).status).toBe(403);
      expect((await outsider.get(`/api/attachments/${img.id}/url`)).status).toBe(403);
      const url = await member.get(`/api/attachments/${img.id}/url`);
      expect(url.body).toEqual({ url: `/api/attachments/${img.id}/content` });
      expect((await member.get(`/api/attachments/${NIL}/url`)).status).toBe(404);
      expect((await member.get('/api/attachments/khong-phai-uuid/content')).status).toBe(404);
    });

    it('đối tượng đã mất khỏi kho → /content trả 404 NOT_FOUND', async () => {
      await setup();
      const a1 = await loginAs(ctx, 'sv1@demo.test');
      const file = (await upload(a1, PNG, 'a.png')).body;
      const row = await ctx.prisma.attachment.findUniqueOrThrow({ where: { id: file.id } });
      await ctx.app.get(StorageService).remove(row.storageKey);
      const res = await a1.get(`/api/attachments/${file.id}/content`);
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ code: 'NOT_FOUND', message: 'Không tìm thấy tệp' });
    });

    it('người đã rời hội thoại không tải được tệp trong đó', async () => {
      const { sv1, sv2, conv, section } = await setup();
      const a1 = await loginAs(ctx, 'sv1@demo.test');
      const file = (await upload(a1, PNG, 'a.png')).body;
      await messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: 'q', body: 'x', attachmentIds: [file.id] });
      await ctx.prisma.enrollment.updateMany({ where: { userId: sv2.id }, data: { status: 'WITHDRAWN' } });
      await membership.syncSectionMembers(section.id);
      const left = await loginAs(ctx, 'sv2@demo.test');
      expect((await left.get(`/api/attachments/${file.id}/content`)).status).toBe(403);
    });
  });

  it('chat.member.added: openDirect (tạo mới cho cả hai, mở lại cho người đã rời) và syncSectionMembers (người mới) phát sau commit', async () => {
    const { sv1, sv2, section, conv } = await setup();
    const added: { conversationId: string; userId: string }[] = [];
    const on = (e: { conversationId: string; userId: string }) => added.push(e);
    events.on(CHAT_EVENTS.memberAdded, on);
    try {
      const d = await conversations.openDirect(sv1.id, sv2.id);
      expect(added.map((e) => e.userId).sort()).toEqual([sv1.id, sv2.id].sort());
      expect(added.every((e) => e.conversationId === d.id)).toBe(true);

      added.length = 0;
      await conversations.openDirect(sv1.id, sv2.id);
      expect(added).toHaveLength(0);

      await ctx.prisma.conversationMember.updateMany({ where: { conversationId: d.id, userId: sv1.id }, data: { leftAt: new Date() } });
      await conversations.openDirect(sv1.id, sv2.id);
      expect(added).toEqual([{ conversationId: d.id, userId: sv1.id }]);

      added.length = 0;
      const sv3 = await f.user({ email: 'sv3@demo.test' });
      await f.enroll(sv3.id, section.id);
      await membership.syncSectionMembers(section.id);
      expect(added.filter((e) => e.userId === sv3.id).map((e) => e.conversationId)).toContain(conv.id);
      expect(added.every((e) => e.userId === sv3.id)).toBe(true);
    } finally {
      events.off(CHAT_EVENTS.memberAdded, on);
    }
  });
});
