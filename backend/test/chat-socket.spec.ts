import { SOCKET_EVENTS, type MessageDto } from '@utt/shared';
import type { Socket } from 'socket.io-client';
import { RedisService } from '../src/config/redis.service';
import { ChatAccessService } from '../src/services/chat/chat-access.service';
import { MembershipService } from '../src/services/chat/membership.service';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, sidOf, socketAs, type Ctx } from './helpers';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Ack = { ok: true; message: MessageDto } | { ok: false; code: string; message: string };

const connected = (s: Socket) =>
  new Promise<void>((resolve, reject) => {
    s.once('connect', () => resolve());
    s.once('disconnect', () => reject(new Error('bị ngắt trước khi nối xong')));
    s.once('connect_error', reject);
  });
const disconnected = (s: Socket, ms = 3000) =>
  new Promise<boolean>((resolve) => {
    if (s.disconnected) return resolve(true);
    s.once('disconnect', () => resolve(true));
    setTimeout(() => resolve(false), ms);
  });
const once = <T>(s: Socket, ev: string, ms = 3000) =>
  new Promise<T>((resolve, reject) => {
    s.once(ev, (d: T) => resolve(d));
    setTimeout(() => reject(new Error(`không nhận được ${ev}`)), ms);
  });
const send = (s: Socket, payload: object) => s.timeout(5000).emitWithAck(SOCKET_EVENTS.clientToServer.messageSend, payload) as Promise<Ack>;

describe('chat socket', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  const sockets: Socket[] = [];
  const open = async (email: string) => {
    const agent = await loginAs(ctx, email);
    const s = await socketAs(ctx, agent);
    sockets.push(s);
    await connected(s);
    return { agent, s };
  };

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
  });
  afterAll(() => ctx.close());
  beforeEach(() => resetDb(ctx.prisma));
  afterEach(() => {
    while (sockets.length) sockets.pop()!.close();
  });

  async function setup() {
    const lecturer = await f.user({ role: 'LECTURER', email: 'gv@demo.test', name: 'Giảng Viên A' });
    const sv1 = await f.user({ email: 'sv1@demo.test', name: 'Sinh Viên Một' });
    const sv2 = await f.user({ email: 'sv2@demo.test', name: 'Sinh Viên Hai' });
    const section = await f.section({ lecturerId: lecturer.id });
    await f.enroll(sv1.id, section.id);
    await f.enroll(sv2.id, section.id);
    await ctx.app.get(MembershipService).syncSectionMembers(section.id);
    const conv = await ctx.prisma.conversation.findFirstOrThrow({ where: { sectionId: section.id, type: 'SECTION' } });
    return { lecturer, sv1, sv2, section, conv };
  }

  it('lỗi nội bộ khi bắt tay → connect_error HANDSHAKE_FAILED (không phải UNAUTHENTICATED); không cookie vẫn UNAUTHENTICATED', async () => {
    await f.user({ email: 'sv1@demo.test' });
    const agent = await loginAs(ctx, 'sv1@demo.test');
    const spy = jest.spyOn(ctx.app.get(ChatAccessService), 'listActiveConversationIds').mockRejectedValueOnce(new Error('db down'));
    const s = await socketAs(ctx, agent);
    sockets.push(s);
    const err = await new Promise<Error>((resolve) => s.once('connect_error', resolve));
    expect(err.message).toBe('HANDSHAKE_FAILED');
    spy.mockRestore();
    const anon = await socketAs(ctx);
    sockets.push(anon);
    const err2 = await new Promise<Error>((resolve) => anon.once('connect_error', resolve));
    expect(err2.message).toBe('UNAUTHENTICATED');
  });

  it('không có cookie → bị ngắt kết nối', async () => {
    const s = await socketAs(ctx);
    sockets.push(s);
    expect(await disconnected(s)).toBe(true);
    expect(s.connected).toBe(false);
  });

  it('tài khoản PENDING → bị ngắt kết nối', async () => {
    await f.user({ email: 'cho@demo.test', status: 'PENDING' });
    const agent = await loginAs(ctx, 'cho@demo.test');
    const s = await socketAs(ctx, agent);
    sockets.push(s);
    expect(await disconnected(s)).toBe(true);
  });

  it('trang đang hiện người khác với phiên trong cookie → từ chối; đúng người thì nối được', async () => {
    const { sv1, sv2 } = await setup();
    const agent = await loginAs(ctx, 'sv2@demo.test');
    const stale = await socketAs(ctx, agent, { userId: sv1.id });
    sockets.push(stale);
    const err = await new Promise<Error>((resolve, reject) => {
      stale.once('connect_error', resolve);
      stale.once('connect', () => reject(new Error('không được nối')));
    });
    expect(err.message).toBe('UNAUTHENTICATED');
    const right = await socketAs(ctx, agent, { userId: sv2.id });
    sockets.push(right);
    await connected(right);
  });

  it('A gửi → B nhận message:new, người ngoài hội thoại không nhận', async () => {
    const { conv } = await setup();
    await f.user({ email: 'la@demo.test' });
    const a = await open('sv1@demo.test');
    const b = await open('sv2@demo.test');
    const outsider = await open('la@demo.test');
    let leaked = false;
    outsider.s.on(SOCKET_EVENTS.serverToClient.messageNew, () => (leaked = true));
    const got = once<MessageDto>(b.s, SOCKET_EVENTS.serverToClient.messageNew);
    const ack = await send(a.s, { conversationId: conv.id, clientId: 'c-1', body: 'xin chào' });
    expect(ack.ok).toBe(true);
    const msg = await got;
    expect(msg.body).toBe('xin chào');
    expect(msg.sender.name).toBe('Sinh Viên Một');
    await sleep(200);
    expect(leaked).toBe(false);
  });

  it('ack lỗi có code, không tin senderId do client gửi, gửi lại cùng clientId trả cùng tin', async () => {
    const { conv, sv2 } = await setup();
    const a = await open('sv1@demo.test');
    const bad = await send(a.s, { conversationId: conv.id, clientId: 'c-x', body: '   ' });
    expect(bad).toMatchObject({ ok: false, code: 'VALIDATION' });
    const r1 = await send(a.s, { conversationId: conv.id, clientId: 'c-2', body: 'một', senderId: sv2.id });
    const r2 = await send(a.s, { conversationId: conv.id, clientId: 'c-2', body: 'một' });
    expect(r1.ok && r2.ok).toBe(true);
    if (r1.ok && r2.ok) {
      expect(r1.message.sender.name).toBe('Sinh Viên Một');
      expect(r2.message.id).toBe(r1.message.id);
    }
    expect(await ctx.prisma.message.count()).toBe(1);
  });

  it('SV WITHDRAWN đang nối: nhận conversation:removed, không nhận tin mới, gửi → ack {ok:false, code:"FORBIDDEN"}', async () => {
    const { conv, section, sv2 } = await setup();
    const a = await open('sv1@demo.test');
    const b = await open('sv2@demo.test');
    const removed = once<{ conversationId: string }>(b.s, SOCKET_EVENTS.serverToClient.conversationRemoved);
    await ctx.prisma.enrollment.update({ where: { userId_sectionId: { userId: sv2.id, sectionId: section.id } }, data: { status: 'WITHDRAWN' } });
    await ctx.app.get(MembershipService).syncSectionMembers(section.id);
    expect((await removed).conversationId).toBe(conv.id);

    let leaked = false;
    b.s.on(SOCKET_EVENTS.serverToClient.messageNew, () => (leaked = true));
    expect((await send(a.s, { conversationId: conv.id, clientId: 'c-3', body: 'sau khi rút' })).ok).toBe(true);
    await sleep(300);
    expect(leaked).toBe(false);
    expect(await send(b.s, { conversationId: conv.id, clientId: 'c-4', body: 'tôi vẫn gửi' })).toMatchObject({ ok: false, code: 'FORBIDDEN' });
  });

  it('logout → socket của phiên đó bị ngắt, phiên khác vẫn nối', async () => {
    await setup();
    const a1 = await open('sv1@demo.test');
    const a2 = await open('sv1@demo.test');
    const res = await a1.agent.post('/api/auth/logout');
    expect([200, 201, 204]).toContain(res.status);
    expect(await disconnected(a1.s)).toBe(true);
    await sleep(200);
    expect(a2.s.connected).toBe(true);
  });

  it('message:read cập nhật lastReadMessageId', async () => {
    const { conv, sv2 } = await setup();
    const a = await open('sv1@demo.test');
    const b = await open('sv2@demo.test');
    const ack = await send(a.s, { conversationId: conv.id, clientId: 'c-5', body: 'đọc đi' });
    if (!ack.ok) throw new Error('gửi thất bại');
    const r = (await b.s.timeout(5000).emitWithAck(SOCKET_EVENTS.clientToServer.messageRead, { conversationId: conv.id, messageId: ack.message.id })) as { ok: boolean };
    expect(r.ok).toBe(true);
    const m = await ctx.prisma.conversationMember.findUniqueOrThrow({ where: { conversationId_userId: { conversationId: conv.id, userId: sv2.id } } });
    expect(m.lastReadMessageId).toBe(ack.message.id);
  });

  it('A mở hội thoại riêng bằng REST sau khi đã nối → B nhận conversation:new rồi message:new', async () => {
    const { sv2 } = await setup();
    const a = await open('sv1@demo.test');
    const b = await open('sv2@demo.test');
    const created = once<{ conversationId: string }>(b.s, SOCKET_EVENTS.serverToClient.conversationNew);
    const res = await a.agent.post('/api/conversations/direct').send({ userId: sv2.id });
    expect(res.status).toBe(200);
    expect((await created).conversationId).toBe(res.body.id);
    const got = once<MessageDto>(b.s, SOCKET_EVENTS.serverToClient.messageNew);
    expect((await send(a.s, { conversationId: res.body.id, clientId: 'd-1', body: 'chào bạn' })).ok).toBe(true);
    expect((await got).body).toBe('chào bạn');
    // B trả lời, A (người mở) cũng nhận được.
    const back = once<MessageDto>(a.s, SOCKET_EVENTS.serverToClient.messageNew);
    expect((await send(b.s, { conversationId: res.body.id, clientId: 'd-2', body: 'chào lại' })).ok).toBe(true);
    expect((await back).body).toBe('chào lại');
  });

  it('SV được thêm vào lớp sau khi đã nối (roster) → nhận conversation:new và tin mới', async () => {
    const { sv1, section, conv } = await setup();
    const sv3 = await f.user({ email: 'sv3@demo.test', name: 'Sinh Viên Ba' });
    const c = await open('sv3@demo.test');
    const a = await open('sv1@demo.test');
    const created = once<{ conversationId: string }>(c.s, SOCKET_EVENTS.serverToClient.conversationNew);
    await f.enroll(sv3.id, section.id);
    await ctx.app.get(MembershipService).syncSectionMembers(section.id);
    await created;
    const got = once<MessageDto>(c.s, SOCKET_EVENTS.serverToClient.messageNew);
    expect((await send(a.s, { conversationId: conv.id, clientId: 'r-1', body: 'chào bạn mới' })).ok).toBe(true);
    expect((await got).body).toBe('chào bạn mới');
    expect(sv1.id).toBeTruthy();
  });

  it('phiên bị xóa trong Redis khi đang nối → message:send ack UNAUTHENTICATED và socket bị ngắt', async () => {
    const { conv } = await setup();
    const a = await open('sv1@demo.test');
    await ctx.app.get(RedisService).client.del('sess:' + sidOf(a.agent));
    const ack = await send(a.s, { conversationId: conv.id, clientId: 'x-1', body: 'không được gửi' });
    expect(ack).toMatchObject({ ok: false, code: 'UNAUTHENTICATED' });
    expect(await disconnected(a.s)).toBe(true);
    expect(await ctx.prisma.message.count()).toBe(0);
  });

  it('tài khoản bị chuyển PENDING khi đang nối → message:send ack UNAUTHENTICATED và socket bị ngắt', async () => {
    const { conv, sv1 } = await setup();
    const a = await open('sv1@demo.test');
    await ctx.prisma.user.update({ where: { id: sv1.id }, data: { status: 'PENDING' } });
    expect(await send(a.s, { conversationId: conv.id, clientId: 'p-1', body: 'không được gửi' })).toMatchObject({ ok: false, code: 'UNAUTHENTICATED' });
    expect(await disconnected(a.s)).toBe(true);
  });

  it('phiên sắp hết hạn → socket tự ngắt đúng lúc, không cần gửi gì', async () => {
    await setup();
    const agent = await loginAs(ctx, 'sv1@demo.test');
    await ctx.app.get(RedisService).client.expire('sess:' + sidOf(agent), 2);
    const s = await socketAs(ctx, agent);
    sockets.push(s);
    await connected(s);
    expect(await disconnected(s, 6000)).toBe(true);
  });

  it('Origin lạ bị từ chối, Origin của ứng dụng được nhận', async () => {
    await setup();
    const agent = await loginAs(ctx, 'sv1@demo.test');
    const bad = await socketAs(ctx, agent, { origin: 'https://evil.example' });
    sockets.push(bad);
    expect(await disconnected(bad)).toBe(true);
    expect(bad.connected).toBe(false);
    const good = await socketAs(ctx, agent, { origin: process.env.APP_ORIGIN });
    sockets.push(good);
    await connected(good);
  });
});
