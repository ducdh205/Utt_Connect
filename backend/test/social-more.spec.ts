import { randomUUID } from 'node:crypto';
import { RedisService } from '../src/config/redis.service';
import { MembershipService } from '../src/services/chat/membership.service';
import { ReadReceiptsService } from '../src/services/chat/read-receipts.service';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

// WebM (EBML) tối thiểu: đủ để nhận ra là tin nhắn thoại.
const WEBM = Buffer.concat([Buffer.from('1a45dfa3', 'hex'), Buffer.alloc(64, 1)]);
const OGG = Buffer.concat([Buffer.from('OggS', 'latin1'), Buffer.alloc(64, 1)]);
const M4A = Buffer.concat([Buffer.from('00000020', 'hex'), Buffer.from('ftypM4A ', 'latin1'), Buffer.alloc(64, 1)]);

/** Những tính năng mạng xã hội còn thiếu: cảm xúc, sửa/chuyển tiếp tin, ai đã xem, tìm kiếm chung, tin nhắn thoại. */
describe('cảm xúc, sửa và chuyển tiếp tin, ai đã xem, tìm kiếm, tin thoại', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    await ctx.app.get(RedisService).client.flushdb();
    ctx.clock.set('2026-12-08T03:00:00Z');
  });

  async function world() {
    const sv1 = await f.user({ email: 'sv1@demo.test', name: 'Một' });
    const sv2 = await f.user({ email: 'sv2@demo.test', name: 'Hai' });
    const sv3 = await f.user({ email: 'sv3@demo.test', name: 'Ba' });
    return { sv1, sv2, sv3, a: await loginAs(ctx, 'sv1@demo.test'), b: await loginAs(ctx, 'sv2@demo.test'), c: await loginAs(ctx, 'sv3@demo.test') };
  }

  describe('cảm xúc', () => {
    it('chọn một trong các cảm xúc, đổi được; bài trả myReaction và các cảm xúc nhiều nhất', async () => {
      const { a, b, c } = await world();
      const post = (await a.post('/api/posts').send({ topic: 'STUDY', body: 'bài' })).body;
      expect(post).toMatchObject({ myReaction: null, topReactions: [] });

      const r1 = await b.post(`/api/posts/${post.id}/react`).send({ kind: 'LOVE' });
      expect(r1.status).toBe(200);
      expect(r1.body).toMatchObject({ reactionCount: 1, reactedByMe: true, myReaction: 'LOVE', topReactions: ['LOVE'] });
      await c.post(`/api/posts/${post.id}/react`).send({ kind: 'HAHA' });
      await a.post(`/api/posts/${post.id}/react`).send({ kind: 'HAHA' });
      // Đổi cảm xúc: vẫn một lượt.
      const r2 = await b.post(`/api/posts/${post.id}/react`).send({ kind: 'HAHA' });
      expect(r2.body).toMatchObject({ reactionCount: 3, myReaction: 'HAHA', topReactions: ['HAHA'] });
      // Không gửi kind → Thích như cũ.
      const r3 = await c.post(`/api/posts/${post.id}/react`).send({});
      expect(r3.body).toMatchObject({ reactionCount: 3, myReaction: 'LIKE', topReactions: ['HAHA', 'LIKE'] });
      expect((await b.post(`/api/posts/${post.id}/react`).send({ kind: 'XYZ' })).status).toBe(422);

      const feed = (await b.get('/api/feed')).body.items[0];
      expect(feed).toMatchObject({ reactionCount: 3, myReaction: 'HAHA', topReactions: ['HAHA', 'LIKE'] });
      expect((await b.delete(`/api/posts/${post.id}/react`)).body).toMatchObject({ reactionCount: 2, myReaction: null, reactedByMe: false });
    });
  });

  describe('sửa tin nhắn', () => {
    it('người gửi sửa trong 24 giờ: có editedAt; người khác 403; quá hạn 409; từ tục 422', async () => {
      const { sv2, a, b } = await world();
      const dm = (await a.post('/api/conversations/direct').send({ userId: sv2.id })).body.id as string;
      const m = (await a.post(`/api/conversations/${dm}/messages`).send({ clientId: 'c1', body: 'hẹn 7 giờ' })).body;
      expect(m.editedAt).toBeNull();
      const res = await a.patch(`/api/messages/${m.id}`).send({ body: 'hẹn 8 giờ nhé' });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: m.id, body: 'hẹn 8 giờ nhé', editedAt: expect.any(String) });
      const seen = (await b.get(`/api/conversations/${dm}/messages`)).body.items.find((x: { id: string }) => x.id === m.id);
      expect(seen).toMatchObject({ body: 'hẹn 8 giờ nhé', editedAt: expect.any(String) });
      expect((await b.patch(`/api/messages/${m.id}`).send({ body: 'chiếm' })).status).toBe(403);
      expect((await a.patch(`/api/messages/${m.id}`).send({ body: 'đm' })).status).toBe(422);
      expect((await a.patch(`/api/messages/${m.id}`).send({ body: '  ' })).status).toBe(422);
      await ctx.prisma.message.update({ where: { id: m.id }, data: { createdAt: new Date(Date.now() - 25 * 3_600_000) } });
      expect((await a.patch(`/api/messages/${m.id}`).send({ body: 'muộn' })).status).toBe(409);
    });

    it('chặn nhau: cả hai bên không sửa được tin trong đoạn chat riêng, vẫn thu hồi được; tin ở nhóm lớp vẫn sửa được', async () => {
      const { sv1, sv2, a, b } = await world();
      const lecturer = await f.user({ email: 'gv1@demo.test', name: 'Giảng Viên', role: 'LECTURER' });
      const section = await f.section({ lecturerId: lecturer.id });
      for (const u of [sv1, sv2]) await f.enroll(u.id, section.id);
      await ctx.app.get(MembershipService).syncSectionMembers(section.id);
      const group = await ctx.prisma.conversation.findFirstOrThrow({ where: { sectionId: section.id, type: 'SECTION' } });
      const dm = (await a.post('/api/conversations/direct').send({ userId: sv2.id })).body.id as string;
      const say = async (agent: typeof a, conv: string, body: string) =>
        (await agent.post(`/api/conversations/${conv}/messages`).send({ clientId: randomUUID(), body })).body.id as string;
      const [ofA, ofB, inClass] = [await say(a, dm, 'của A'), await say(b, dm, 'của B'), await say(b, group.id, 'ở lớp')];
      await a.post('/api/blocks').send({ userId: sv2.id }).expect(201);

      const refused = await b.post(`/api/conversations/${dm}/messages`).send({ clientId: randomUUID(), body: 'mới' });
      for (const [agent, id] of [[a, ofA], [b, ofB]] as const) {
        const res = await agent.patch(`/api/messages/${id}`).send({ body: 'chữ mới' });
        expect([res.status, res.body.message]).toEqual([403, refused.body.message]);
      }
      expect((await ctx.prisma.message.findUniqueOrThrow({ where: { id: ofB } })).body).toBe('của B');
      expect((await b.patch(`/api/messages/${inClass}`).send({ body: 'ở lớp, sửa' })).status).toBe(200);
      expect((await b.delete(`/api/messages/${ofB}`)).status).toBe(200);

      await a.delete(`/api/blocks/${sv2.id}`).expect(200);
      expect((await a.patch(`/api/messages/${ofA}`).send({ body: 'bỏ chặn rồi' })).status).toBe(200);
    });
  });

  describe('chuyển tiếp tin nhắn', () => {
    it('chuyển tin (kèm tệp) sang hội thoại khác mình là thành viên; tin mới có forwarded; hội thoại không thuộc về mình 403', async () => {
      const { sv2, sv3, a, b } = await world();
      const dmB = (await a.post('/api/conversations/direct').send({ userId: sv2.id })).body.id as string;
      const dmC = (await a.post('/api/conversations/direct').send({ userId: sv3.id })).body.id as string;
      const up = (await b.post('/api/uploads').attach('file', Buffer.from('%PDF-1.4 tài liệu'), { filename: 'de-cuong.pdf', contentType: 'application/pdf' })).body;
      const m = (await b.post(`/api/conversations/${dmB}/messages`).send({ clientId: 'c1', body: 'đề cương nè', attachmentIds: [up.id] })).body;

      const res = await a.post(`/api/messages/${m.id}/forward`).send({ conversationIds: [dmC] });
      expect(res.status).toBe(201);
      expect(res.body.items).toHaveLength(1);
      const fwd = res.body.items[0];
      expect(fwd).toMatchObject({ conversationId: dmC, body: 'đề cương nè', forwarded: true, sender: { name: 'Một' } });
      expect(fwd.attachments).toEqual([expect.objectContaining({ name: 'de-cuong.pdf', mime: 'application/pdf' })]);
      expect(fwd.attachments[0].id).not.toBe(up.id);
      // Người nhận ở hội thoại mới tải được tệp.
      const c = await loginAs(ctx, 'sv3@demo.test');
      expect((await c.get(`/api/attachments/${fwd.attachments[0].id}/content`)).status).toBe(200);

      // b không ở trong dmC.
      expect((await b.post(`/api/messages/${m.id}/forward`).send({ conversationIds: [dmC] })).status).toBe(403);
      expect((await a.post(`/api/messages/${m.id}/forward`).send({ conversationIds: [] })).status).toBe(422);
    });
  });

  describe('ai đã xem', () => {
    it('người gửi trong nhóm lớp xem được ai đã xem tin của mình; người khác (không phải giảng viên) 403', async () => {
      const lecturer = await f.user({ role: 'LECTURER', email: 'gv@demo.test', name: 'Giảng Viên' });
      const { sv1, sv2, sv3, a, b } = await world();
      const section = await f.section({ lecturerId: lecturer.id });
      for (const u of [sv1, sv2, sv3]) await f.enroll(u.id, section.id);
      await ctx.app.get(MembershipService).syncSectionMembers(section.id);
      const conv = await ctx.prisma.conversation.findFirstOrThrow({ where: { sectionId: section.id, type: 'SECTION' } });
      const m = (await a.post(`/api/conversations/${conv.id}/messages`).send({ clientId: 'c1', body: 'mai nghỉ học nhé' })).body;
      await ctx.app.get(ReadReceiptsService).markRead(sv2.id, conv.id, m.id);

      const res = await a.get(`/api/conversations/${conv.id}/messages/${m.id}/reads`);
      expect(res.status).toBe(200);
      expect(res.body.read.map((u: { name: string }) => u.name)).toEqual(['Hai']);
      expect(res.body.unread.map((u: { name: string }) => u.name).sort()).toEqual(['Ba', 'Giảng Viên']);
      expect((await b.get(`/api/conversations/${conv.id}/messages/${m.id}/reads`)).status).toBe(403);
    });
  });

  describe('tìm kiếm chung', () => {
    it('tìm bài viết và tin bán không cần dấu; bài đã ẩn không ra', async () => {
      const { a, b } = await world();
      await a.post('/api/posts').send({ topic: 'STUDY', body: 'Ai có đề cương Giải tích 1 không?' });
      const hidden = (await a.post('/api/posts').send({ topic: 'STUDY', body: 'Giải tích bị xóa' })).body;
      await a.delete(`/api/posts/${hidden.id}`);
      await a.post('/api/posts').send({ topic: 'STUDY', body: 'Chuyện khác' });
      const posts = await b.get('/api/search/posts').query({ q: 'giai tich' });
      expect(posts.status).toBe(200);
      expect(posts.body.items.map((p: { body: string }) => p.body)).toEqual(['Ai có đề cương Giải tích 1 không?']);
      expect((await b.get('/api/search/posts').query({ q: ' ' })).body.items).toEqual([]);

      await a.post('/api/market/listings').send({ title: 'Máy tính Casio fx-580', price: 300000, category: 'Đồ điện tử' });
      await a.post('/api/market/listings').send({ title: 'Giáo trình Kinh tế', price: 30000, category: 'Giáo trình', description: 'có ghi chú casio' });
      await a.post('/api/market/listings').send({ title: 'Áo đồng phục', price: 50000, category: 'Khác' });
      const listings = await b.get('/api/market/listings').query({ q: 'CASIO' });
      expect(listings.body.items.map((l: { title: string }) => l.title).sort()).toEqual(['Giáo trình Kinh tế', 'Máy tính Casio fx-580']);
    });
  });

  describe('tin nhắn thoại', () => {
    it('tải lên bản ghi âm WebM / Ogg / M4A được nhận đúng loại âm thanh và phát trực tiếp', async () => {
      const { a } = await world();
      for (const [buf, name, mime] of [
        [WEBM, 'voice.webm', 'audio/webm'],
        [OGG, 'voice.ogg', 'audio/ogg'],
        [M4A, 'voice.m4a', 'audio/mp4'],
      ] as const) {
        const up = await a.post('/api/uploads').attach('file', buf, { filename: name, contentType: mime });
        expect(up.status).toBe(201);
        expect(up.body.mime).toBe(mime);
        const content = await a.get(`/api/attachments/${up.body.id}/content`);
        expect(content.headers['content-type']).toContain(mime);
        expect(content.headers['content-disposition']).toMatch(/^inline/);
      }
    });
  });
});
