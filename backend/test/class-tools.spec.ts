import { SOCKET_EVENTS } from '@utt/shared';
import type { Queue } from 'bullmq';
import { NOTIFICATIONS_QUEUE } from '../src/config/queues';
import { ChatGateway } from '../src/services/chat/chat.gateway';
import { MembershipService } from '../src/services/chat/membership.service';
import { MessageActionsService } from '../src/services/chat/message-actions.service';
import { MessagesService } from '../src/services/chat/messages.service';
import { PollsService } from '../src/services/chat/polls.service';
import { DeadlinesService } from '../src/services/classes/deadlines.service';
import { GroupsService } from '../src/services/classes/groups.service';
import { NotificationsService } from '../src/services/notifications/notifications.service';
import { PushService } from '../src/services/notifications/push.service';
import { isQuietNow, msUntilQuietEnds } from '../src/utils/quiet-hours';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, socketAs, type Ctx } from './helpers';

describe('công cụ lớp học: nhóm, hạn nộp, bình chọn, ghim, giờ yên lặng', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let groups: GroupsService;
  let deadlines: DeadlinesService;
  let polls: PollsService;
  let messages: MessagesService;
  let messageActions: MessageActionsService;
  let notifications: NotificationsService;
  let queue: Queue;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
    groups = ctx.app.get(GroupsService);
    deadlines = ctx.app.get(DeadlinesService);
    polls = ctx.app.get(PollsService);
    messages = ctx.app.get(MessagesService);
    messageActions = ctx.app.get(MessageActionsService);
    notifications = ctx.app.get(NotificationsService);
    queue = ctx.app.get(NOTIFICATIONS_QUEUE);
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    await queue.obliterate({ force: true });
    ctx.clock.set('2026-12-08T03:00:00Z');
  });

  async function setup() {
    const lecturer = await f.user({ role: 'LECTURER', email: 'gv@demo.test', name: 'Giảng Viên A' });
    const leader = await f.user({ email: 'lt@demo.test', name: 'Lớp Trưởng' });
    const sv1 = await f.user({ email: 'sv1@demo.test', name: 'Sinh Viên Một' });
    const sv2 = await f.user({ email: 'sv2@demo.test', name: 'Sinh Viên Hai' });
    const sv3 = await f.user({ email: 'sv3@demo.test', name: 'Sinh Viên Ba' });
    const stranger = await f.user({ email: 'la@demo.test', name: 'Người Lạ' });
    const section = await f.section({ lecturerId: lecturer.id });
    await f.enroll(leader.id, section.id, { isLeader: true });
    for (const u of [sv1, sv2, sv3]) await f.enroll(u.id, section.id);
    await ctx.app.get(MembershipService).syncSectionMembers(section.id);
    const chatConv = await ctx.prisma.conversation.findFirstOrThrow({ where: { sectionId: section.id, type: 'SECTION' } });
    return { lecturer, leader, sv1, sv2, sv3, stranger, section, chatConv };
  }

  describe('nhóm bài tập', () => {
    it('lớp trưởng chia nhóm được, mỗi nhóm có hội thoại ASSIGNMENT; SV thường → 403', async () => {
      const { leader, sv1, sv2, sv3, section } = await setup();
      const created = await groups.createGroups(section.id, leader.id, [
        { name: 'Nhóm 1', userIds: [sv1.id, sv2.id] },
        { name: 'Nhóm 2', userIds: [sv3.id] },
      ]);
      expect(created).toHaveLength(2);
      const convs = await ctx.prisma.conversation.findMany({ where: { sectionId: section.id, type: 'ASSIGNMENT' } });
      expect(convs).toHaveLength(2);
      const members = await ctx.prisma.conversationMember.findMany({ where: { conversationId: created[0].conversationId! } });
      expect(members.map((m) => m.userId)).toEqual(expect.arrayContaining([sv1.id, sv2.id]));

      await expect(groups.createGroups(section.id, sv1.id, [{ name: 'X', userIds: [] }])).rejects.toMatchObject({ status: 403 });
      const agent = await loginAs(ctx, 'sv1@demo.test');
      const res = await agent.post(`/api/sections/${section.id}/groups`).send({ groups: [{ name: 'X', userIds: [sv1.id] }] });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('lớp trưởng gọi qua HTTP: tạo và liệt kê nhóm', async () => {
      const { sv1, sv2, section } = await setup();
      const agent = await loginAs(ctx, 'lt@demo.test');
      const res = await agent.post(`/api/sections/${section.id}/groups`).send({ groups: [{ name: 'Nhóm A', userIds: [sv1.id, sv2.id] }] });
      expect(res.status).toBe(201);
      const list = await agent.get(`/api/sections/${section.id}/groups`);
      expect(list.status).toBe(200);
      expect(list.body.items[0]).toMatchObject({ name: 'Nhóm A' });
      expect(list.body.items[0].members).toHaveLength(2);
      expect(list.body.nextCursor).toBeNull();
    });

    it('thêm SV vào nhóm thứ hai cùng lớp → 409', async () => {
      const { lecturer, sv1, sv2, section } = await setup();
      await groups.createGroups(section.id, lecturer.id, [{ name: 'Nhóm 1', userIds: [sv1.id] }]);
      await expect(groups.createGroups(section.id, lecturer.id, [{ name: 'Nhóm 2', userIds: [sv2.id, sv1.id] }])).rejects.toMatchObject({
        status: 409,
        code: 'CONFLICT',
      });
      expect(await ctx.prisma.assignmentGroup.count({ where: { sectionId: section.id } })).toBe(1);
      expect(await ctx.prisma.conversation.count({ where: { type: 'ASSIGNMENT' } })).toBe(1);
    });

    it('tạo nhóm: socket đang nối của thành viên nhận conversation:new và vào phòng', async () => {
      const { lecturer, sv1, sv2, section } = await setup();
      const socket = await socketAs(ctx, await loginAs(ctx, 'sv1@demo.test'));
      try {
        await new Promise<void>((resolve, reject) => {
          socket.once('connect', () => resolve());
          socket.once('connect_error', reject);
        });
        const got = new Promise<{ conversationId: string }>((resolve, reject) => {
          socket.once(SOCKET_EVENTS.serverToClient.conversationNew, resolve);
          setTimeout(() => reject(new Error('không nhận được conversation:new')), 3000);
        });
        const [g] = await groups.createGroups(section.id, lecturer.id, [{ name: 'Nhóm Live', userIds: [sv1.id, sv2.id] }]);
        expect((await got).conversationId).toBe(g.conversationId);
        const msg = new Promise<{ body: string }>((resolve, reject) => {
          socket.once(SOCKET_EVENTS.serverToClient.messageNew, resolve);
          setTimeout(() => reject(new Error('không nhận được message:new')), 3000);
        });
        await messages.sendMessage(sv2.id, { conversationId: g.conversationId!, clientId: 'live-1', body: 'xin chào nhóm' });
        expect((await msg).body).toBe('xin chào nhóm');
      } finally {
        socket.close();
      }
    });

    it('người ngoài lớp trong danh sách → 422', async () => {
      const { lecturer, stranger, section } = await setup();
      await expect(groups.createGroups(section.id, lecturer.id, [{ name: 'N', userIds: [stranger.id] }])).rejects.toMatchObject({ status: 422 });
    });

    it('randomGroups chỉ đề xuất, chia đều, không lưu', async () => {
      const { lecturer, leader, sv1, sv2, sv3, section } = await setup();
      const proposal = await groups.randomGroups(section.id, 2);
      const all = proposal.flatMap((g) => g.userIds).sort();
      expect(all).toEqual([leader.id, sv1.id, sv2.id, sv3.id].sort());
      expect(proposal.map((g) => g.userIds.length).sort()).toEqual([2, 2]);
      expect(new Set(proposal.map((g) => g.name)).size).toBe(proposal.length);
      expect(await ctx.prisma.assignmentGroup.count()).toBe(0);
      expect(lecturer.id).toBeTruthy();
    });
  });

  describe('hạn nộp', () => {
    it('chỉ giảng viên của lớp tạo hạn nộp; lớp trưởng và SV → 403', async () => {
      const { lecturer, leader, section } = await setup();
      const dueAt = new Date('2026-12-20T10:00:00Z');
      const d = await deadlines.createDeadline(section.id, lecturer.id, { title: 'Nộp bài 1', kind: 'SUBMISSION', dueAt });
      expect(d.title).toBe('Nộp bài 1');
      await expect(deadlines.createDeadline(section.id, leader.id, { title: 'x', kind: 'EXAM', dueAt })).rejects.toMatchObject({ status: 403 });
      const sv = await loginAs(ctx, 'sv1@demo.test');
      expect((await sv.post(`/api/sections/${section.id}/deadlines`).send({ title: 'x', kind: 'EXAM', dueAt: dueAt.toISOString() })).status).toBe(403);
      const gv = await loginAs(ctx, 'gv@demo.test');
      const ok = await gv.post(`/api/sections/${section.id}/deadlines`).send({ title: 'Thi giữa kỳ', kind: 'EXAM', dueAt: dueAt.toISOString() });
      expect(ok.status).toBe(201);
      expect((await gv.post(`/api/sections/${section.id}/deadlines`).send({ title: '', kind: 'EXAM', dueAt: 'khong-phai-ngay' })).status).toBe(422);
      const mine = await sv.get('/api/deadlines');
      expect(mine.status).toBe(200);
      expect(mine.body.items.map((x: { title: string }) => x.title).sort()).toEqual(['Nộp bài 1', 'Thi giữa kỳ']);
      expect(mine.body.items[0]).toMatchObject({ sectionId: section.id });
    });

    it('hạn nộp ở thời điểm đã qua → 422', async () => {
      const { section } = await setup();
      const gv = await loginAs(ctx, 'gv@demo.test');
      const res = await gv.post(`/api/sections/${section.id}/deadlines`).send({ title: 'Nộp muộn', kind: 'SUBMISSION', dueAt: '2026-12-07T03:00:00Z' });
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/đã qua/);
    });

    it('sendDueReminders lúc dueAt-24h gửi một lần; chạy lại → 0', async () => {
      const { sv1, sv2, sv3, leader, section, lecturer } = await setup();
      await ctx.prisma.enrollment.update({ where: { userId_sectionId: { userId: sv3.id, sectionId: section.id } }, data: { status: 'WITHDRAWN' } });
      const dueAt = new Date('2026-12-09T03:00:00Z');
      await deadlines.createDeadline(section.id, lecturer.id, { title: 'Nộp bài 2', kind: 'SUBMISSION', dueAt });
      await deadlines.createDeadline(section.id, lecturer.id, { title: 'Xa', kind: 'EXAM', dueAt: new Date('2026-12-30T03:00:00Z') });

      expect(await deadlines.sendDueReminders(new Date(dueAt.getTime() - 24 * 3_600_000 - 60_000))).toBe(0);
      expect(await deadlines.sendDueReminders(new Date(dueAt.getTime() - 24 * 3_600_000))).toBe(3);
      const rows = await ctx.prisma.notification.findMany({ where: { type: 'deadline.due' } });
      expect(rows.map((r) => r.userId).sort()).toEqual([leader.id, sv1.id, sv2.id].sort());
      expect(rows[0].payload).toMatchObject({ url: `/classes/${section.id}?tab=deadlines`, sectionId: section.id });
      expect(await deadlines.sendDueReminders(new Date(dueAt.getTime() - 3_600_000))).toBe(0);
      expect(await ctx.prisma.notification.count({ where: { type: 'deadline.due' } })).toBe(3);
      // quá hạn thì không nhắc
      await ctx.prisma.deadline.updateMany({ data: { remindedAt: null } });
      expect(await deadlines.sendDueReminders(new Date(dueAt.getTime() + 1000))).toBe(0);
    });
  });

  describe('sửa lỗi nhỏ', () => {
    it('notify lỗi một lần → lần chạy sau vẫn nhắc', async () => {
      const { section, lecturer } = await setup();
      const dueAt = new Date('2026-12-09T03:00:00Z');
      await deadlines.createDeadline(section.id, lecturer.id, { title: 'Nộp bài 3', kind: 'SUBMISSION', dueAt });
      const now = new Date(dueAt.getTime() - 3_600_000);
      const spy = jest.spyOn(notifications, 'notify').mockRejectedValueOnce(new Error('boom'));
      await expect(deadlines.sendDueReminders(now)).rejects.toThrow('boom');
      spy.mockRestore();
      expect(await deadlines.sendDueReminders(now)).toBeGreaterThan(0);
      expect(await deadlines.sendDueReminders(now)).toBe(0);
    });

    it('tên nhóm đã bắt đầu bằng "Nhóm" thì tiêu đề hội thoại không lặp', async () => {
      const { leader, sv1, section } = await setup();
      const [g] = await groups.createGroups(section.id, leader.id, [{ name: 'Nhóm 1', userIds: [sv1.id] }]);
      const conv = await ctx.prisma.conversation.findUniqueOrThrow({ where: { id: g.conversationId! } });
      expect(conv.title).toMatch(/^Nhóm 1 · /);
    });
  });

  describe('giờ yên lặng', () => {
    it.each([
      ['2026-12-08T16:30:00Z', true], // 23:30 VN, yên lặng 22:00–06:00
      ['2026-12-08T22:59:00Z', true], // 05:59 VN
      ['2026-12-08T23:00:00Z', false], // 06:00 VN
      ['2026-12-08T14:59:00Z', false], // 21:59 VN
    ])('isQuietNow %s → %s', (iso, expected) => {
      expect(isQuietNow({ quietFrom: '22:00', quietTo: '06:00' }, new Date(iso))).toBe(expected);
    });

    it.each([
      ['2026-12-08T16:30:00Z', 6.5 * 3_600_000], // 23:30 VN, yên lặng 22:00–06:00
      ['2026-12-08T22:59:00Z', 60_000], // 05:59 VN
      ['2026-12-08T22:59:59.250Z', 750],
      ['2026-12-08T23:00:00Z', 0], // 06:00 VN
      ['2026-12-08T05:00:00Z', 0], // 12:00 VN
    ])('msUntilQuietEnds %s → %d', (iso, expected) => {
      expect(msUntilQuietEnds({ quietFrom: '22:00', quietTo: '06:00' }, new Date(iso))).toBe(expected);
    });

    it('không đặt giờ yên lặng, hoặc khoảng trong cùng ngày', () => {
      expect(isQuietNow({ quietFrom: null, quietTo: null }, new Date('2026-12-08T16:30:00Z'))).toBe(false);
      expect(isQuietNow({ quietFrom: '12:00', quietTo: '13:00' }, new Date('2026-12-08T05:30:00Z'))).toBe(true); // 12:30 VN
      expect(isQuietNow({ quietFrom: '12:00', quietTo: '13:00' }, new Date('2026-12-08T06:00:00Z'))).toBe(false); // 13:00 VN
    });

    it('trong giờ yên lặng: có Notification, hàng đợi push không có job', async () => {
      const quiet = await f.user({ email: 'quiet@demo.test' });
      const awake = await f.user({ email: 'awake@demo.test' });
      await ctx.prisma.user.update({ where: { id: quiet.id }, data: { quietFrom: '22:00', quietTo: '06:00' } });
      ctx.clock.set('2026-12-08T16:30:00Z');
      await notifications.notify([quiet.id], 'test.quiet', { title: 't', body: 'b', url: '/' });
      expect(await ctx.prisma.notification.count({ where: { userId: quiet.id } })).toBe(1);
      expect(await queue.getJobs(['waiting', 'delayed', 'active', 'prioritized'])).toHaveLength(0);

      await notifications.notify([awake.id], 'test.awake', { title: 't', body: 'b', url: '/' });
      expect(await queue.getJobs(['waiting', 'delayed', 'active', 'prioritized'])).toHaveLength(1);
    });
  });

  it('PushService.send bỏ qua khi người nhận đang trong giờ yên lặng', async () => {
    const u = await f.user({ email: 'q@demo.test' });
    await ctx.prisma.user.update({ where: { id: u.id }, data: { quietFrom: '22:00', quietTo: '06:00' } });
    await ctx.prisma.pushSubscription.create({ data: { userId: u.id, endpoint: 'https://push.example/1', p256dh: 'p', auth: 'a' } });
    const push = ctx.app.get(PushService);
    ctx.clock.set('2026-12-08T16:30:00Z');
    expect(await push.send(u.id, { title: 't' })).toBe(0);
    expect(ctx.push.sent).toHaveLength(0);
    ctx.clock.set('2026-12-08T23:00:00Z');
    expect(await push.send(u.id, { title: 't' })).toBe(1);
  });

  describe('bình chọn', () => {
    it('tạo bình chọn trong hội thoại, mỗi người một phiếu, đổi phiếu được', async () => {
      const { sv1, sv2, stranger, chatConv } = await setup();
      const poll = await polls.createPoll(chatConv.id, sv1.id, { question: 'Học nhóm ở đâu?', options: ['Thư viện', 'Quán cà phê'] });
      const msg = await ctx.prisma.message.findFirstOrThrow({ where: { conversationId: chatConv.id } });
      expect(msg.id).toBe(poll.messageId);

      await polls.vote(sv1.id, poll.id, 0);
      await polls.vote(sv2.id, poll.id, 0);
      await polls.vote(sv1.id, poll.id, 1); // đổi phiếu
      const view = await polls.getPoll(sv1.id, poll.id);
      expect(view.options.map((o) => o.count)).toEqual([1, 1]);
      expect(view.total).toBe(2);
      expect(view.myVote).toBe(1);
      expect(await ctx.prisma.pollVote.count({ where: { pollId: poll.id } })).toBe(2);

      await expect(polls.vote(sv1.id, poll.id, 5)).rejects.toMatchObject({ status: 422 });
      await expect(polls.vote(stranger.id, poll.id, 0)).rejects.toMatchObject({ status: 403 });
      await expect(polls.createPoll(chatConv.id, sv1.id, { question: 'q', options: ['chỉ một'] })).rejects.toMatchObject({ status: 422 });
    });

    it('qua HTTP: tạo, xem, bỏ phiếu; tin có pollId', async () => {
      const { chatConv } = await setup();
      const agent = await loginAs(ctx, 'sv1@demo.test');
      const created = await agent.post(`/api/conversations/${chatConv.id}/polls`).send({ question: 'Chọn giờ?', options: ['8h', '9h', '10h'] });
      expect(created.status).toBe(201);
      const voted = await agent.post(`/api/polls/${created.body.id}/vote`).send({ optionIndex: 2 });
      expect(voted.status).toBe(200);
      expect(voted.body.myVote).toBe(2);
      const msgs = await agent.get(`/api/conversations/${chatConv.id}/messages`);
      expect(msgs.body.items[0].pollId).toBe(created.body.id);
      const other = await loginAs(ctx, 'la@demo.test');
      expect((await other.get(`/api/polls/${created.body.id}`)).status).toBe(403);
    });
  });

  describe('ghim tin', () => {
    it('lớp trưởng ghim tin → pinnedAt có giá trị, emit message:updated; SV thường → 403', async () => {
      const { leader, sv1, chatConv } = await setup();
      const gateway = ctx.app.get(ChatGateway);
      const spy = jest.spyOn(gateway, 'emitToConversation');
      const m = await messages.sendMessage(sv1.id, { conversationId: chatConv.id, clientId: 'p-1', body: 'Mai nộp bài nhé' });

      await expect(messageActions.pinMessage(sv1.id, m.id, true)).rejects.toMatchObject({ status: 403 });
      await messageActions.pinMessage(leader.id, m.id, true);
      const row = await ctx.prisma.message.findUniqueOrThrow({ where: { id: m.id } });
      expect(row.pinnedAt).toEqual(ctx.clock.now());
      expect(spy).toHaveBeenCalledWith(chatConv.id, SOCKET_EVENTS.serverToClient.messageUpdated, expect.objectContaining({ id: m.id, pinnedAt: ctx.clock.now().toISOString() }));

      const agent = await loginAs(ctx, 'lt@demo.test');
      const pinned = await agent.get(`/api/conversations/${chatConv.id}/pinned`);
      expect(pinned.body.items.map((x: { id: string }) => x.id)).toEqual([m.id]);

      await messageActions.pinMessage(leader.id, m.id, false);
      expect((await ctx.prisma.message.findUniqueOrThrow({ where: { id: m.id } })).pinnedAt).toBeNull();
      const svRes = await (await loginAs(ctx, 'sv1@demo.test')).post(`/api/messages/${m.id}/pin`).send({ pinned: true });
      expect(svRes.status).toBe(403);
      spy.mockRestore();
    });

    it('giảng viên ghim được; tin ẩn → 404', async () => {
      const { lecturer, sv1, chatConv } = await setup();
      const m = await messages.sendMessage(sv1.id, { conversationId: chatConv.id, clientId: 'p-2', body: 'ghim' });
      await messageActions.pinMessage(lecturer.id, m.id, true);
      await ctx.prisma.message.update({ where: { id: m.id }, data: { hiddenAt: new Date() } });
      await expect(messageActions.pinMessage(lecturer.id, m.id, false)).rejects.toMatchObject({ status: 404 });
    });

    it('lớp trưởng ghim trong hội thoại nhóm ASSIGNMENT của lớp mình', async () => {
      const { lecturer, leader, sv1, section } = await setup();
      const [g] = await groups.createGroups(section.id, lecturer.id, [{ name: 'N1', userIds: [sv1.id, leader.id] }]);
      const m = await messages.sendMessage(sv1.id, { conversationId: g.conversationId!, clientId: 'g-1', body: 'họp nhóm' });
      await messageActions.pinMessage(leader.id, m.id, true);
      expect((await ctx.prisma.message.findUniqueOrThrow({ where: { id: m.id } })).pinnedAt).not.toBeNull();
    });
  });

  it('POST /api/dev/clock khi DEMO_MODE=false → 404', async () => {
    const off = await bootApp({ DEMO_MODE: 'false' });
    try {
      const res = await off.http().post('/api/dev/clock').send({ offsetDays: 1 });
      expect(res.status).toBe(404);
    } finally {
      await off.close();
    }
  });
});
