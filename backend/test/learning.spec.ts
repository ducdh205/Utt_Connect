import { EventEmitter2 } from '@nestjs/event-emitter';
import { LEARNING_EVENTS, LIFECYCLE_EVENTS, type AnswerAcceptedEvent } from '@utt/shared';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AttachmentsService } from '../src/services/chat/attachments.service';
import { ConversationsService } from '../src/services/chat/conversations.service';
import { MembershipService } from '../src/services/chat/membership.service';
import { MessagesService } from '../src/services/chat/messages.service';
import { ClassesService } from '../src/services/classes/classes.service';
import { ChatExportService } from '../src/services/learning/chat-export.service';
import { CourseReviewsService } from '../src/services/learning/course-reviews.service';
import { QuestionsService } from '../src/services/learning/questions.service';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

const PDF = readFileSync(join(__dirname, 'fixtures', 'small.pdf'));
const NIL = '00000000-0000-4000-8000-000000000000';

describe('learning: hỏi đáp và kinh nghiệm môn học', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let questions: QuestionsService;
  let reviews: CourseReviewsService;
  let chatExport: ChatExportService;
  let classes: ClassesService;
  let messages: MessagesService;
  let conversations: ConversationsService;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
    questions = ctx.app.get(QuestionsService);
    reviews = ctx.app.get(CourseReviewsService);
    chatExport = ctx.app.get(ChatExportService);
    classes = ctx.app.get(ClassesService);
    messages = ctx.app.get(MessagesService);
    conversations = ctx.app.get(ConversationsService);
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
    await ctx.app.get(MembershipService).syncSectionMembers(section.id);
    const conv = await ctx.prisma.conversation.findFirstOrThrow({ where: { sectionId: section.id, type: 'SECTION' } });
    return { lecturer, sv1, sv2, stranger, section, conv, courseId: section.courseId };
  }

  it('người ngoài chọn câu trả lời → 403; người hỏi và giảng viên môn được; phát answer.accepted', async () => {
    const { lecturer, sv1, sv2, stranger, courseId } = await setup();
    const q = await questions.askQuestion(sv1.id, { courseId, title: 'Chương 3 khó', body: 'Ai giải thích giúp?' });
    const a1 = await questions.answer(sv2.id, q.id, 'Xem ví dụ 2');
    const a2 = await questions.answer(lecturer.id, q.id, 'Đọc lại định nghĩa');

    const accepted: AnswerAcceptedEvent[] = [];
    const on = (e: AnswerAcceptedEvent) => accepted.push(e);
    ctx.app.get(EventEmitter2).on(LEARNING_EVENTS.answerAccepted, on);
    try {
      await expect(questions.acceptAnswer(stranger.id, a1.id)).rejects.toMatchObject({ status: 403 });
      await expect(questions.acceptAnswer(sv2.id, a1.id)).rejects.toMatchObject({ status: 403 });
      expect(accepted).toHaveLength(0);

      await questions.acceptAnswer(sv1.id, a1.id);
      expect(accepted).toEqual([{ answerId: a1.id, authorId: sv2.id }]);
      expect((await ctx.prisma.question.findUniqueOrThrow({ where: { id: q.id } })).acceptedAnswerId).toBe(a1.id);
      expect(await ctx.prisma.notification.count({ where: { userId: sv2.id, type: 'answer.accepted' } })).toBe(1);

      await questions.acceptAnswer(lecturer.id, a2.id);
      expect(accepted).toHaveLength(2);
      expect(accepted[1]).toEqual({ answerId: a2.id, authorId: lecturer.id });
      expect((await ctx.prisma.question.findUniqueOrThrow({ where: { id: q.id } })).acceptedAnswerId).toBe(a2.id);
    } finally {
      ctx.app.get(EventEmitter2).off(LEARNING_EVENTS.answerAccepted, on);
    }
    await expect(questions.acceptAnswer(sv1.id, NIL)).rejects.toMatchObject({ status: 404 });
  });

  it('hỏi, trả lời, phân trang cursor và qua HTTP; chưa đăng nhập → 401', async () => {
    const { sv1, stranger, courseId } = await setup();
    const agent = await loginAs(ctx, 'sv1@demo.test');
    const bad = await agent.post(`/api/courses/${courseId}/questions`).send({ title: ' ', body: 'x' });
    expect(bad.status).toBe(422);
    for (let i = 0; i < 3; i++) {
      const r = await agent.post(`/api/courses/${courseId}/questions`).send({ title: `Câu ${i}`, body: 'nội dung' });
      expect(r.status).toBe(201);
    }
    const p1 = await agent.get(`/api/courses/${courseId}/questions?limit=2`);
    expect(p1.body.items).toHaveLength(2);
    expect(p1.body.nextCursor).toEqual(expect.any(String));
    const p2 = await agent.get(`/api/courses/${courseId}/questions?limit=2&cursor=${p1.body.nextCursor}`);
    expect(p2.body.items).toHaveLength(1);
    expect(p2.body.nextCursor).toBeNull();
    expect(p1.body.items[0]).toMatchObject({ title: 'Câu 2', answerCount: 0, acceptedAnswerId: null, author: { id: sv1.id } });

    // Người ngoài lớp nhưng đã đăng nhập vẫn đọc và trả lời được (Q&A mở cho mọi người dùng).
    const other = await loginAs(ctx, 'la@demo.test');
    const qid = p1.body.items[0].id as string;
    const ans = await other.post(`/api/questions/${qid}/answers`).send({ body: 'Mình biết' });
    expect(ans.status).toBe(201);
    const detail = await other.get(`/api/questions/${qid}`);
    expect(detail.body.answers).toHaveLength(1);
    expect(detail.body.canAccept).toBe(false);
    expect((await agent.get(`/api/questions/${qid}`)).body.canAccept).toBe(true);
    expect((await other.post(`/api/answers/${ans.body.id}/accept`)).status).toBe(403);
    expect((await agent.post(`/api/answers/${ans.body.id}/accept`)).status).toBe(201);
    expect((await ctx.http().get(`/api/courses/${courseId}/questions`)).status).toBe(401);
    expect((await agent.get(`/api/courses/${NIL}/questions`)).status).toBe(404);
    expect(stranger.id).toBeDefined();
  });

  it('bị hạn chế đăng bài thì không hỏi hoặc trả lời được', async () => {
    const { sv1, courseId } = await setup();
    const q = await questions.askQuestion(sv1.id, { courseId, title: 'T', body: 'B' });
    await ctx.prisma.restriction.create({ data: { userId: sv1.id, feature: 'POST', until: new Date(ctx.clock.now().getTime() + 86_400_000) } });
    await expect(questions.askQuestion(sv1.id, { courseId, title: 'T2', body: 'B' })).rejects.toMatchObject({ status: 403, code: 'RESTRICTED' });
    await expect(questions.answer(sv1.id, q.id, 'x')).rejects.toMatchObject({ status: 403, code: 'RESTRICTED' });
  });

  it('bị hạn chế đăng bài thì không viết được kinh nghiệm', async () => {
    const { sv1, section, courseId } = await setup();
    await ctx.prisma.classSection.update({ where: { id: section.id }, data: { status: 'ARCHIVED', archivedAt: new Date() } });
    await reviews.writeCourseReview(sv1.id, { courseId, body: 'Hay', difficulty: 3 });
    await ctx.prisma.restriction.create({ data: { userId: sv1.id, feature: 'POST', until: new Date(ctx.clock.now().getTime() + 86_400_000) } });
    await expect(reviews.writeCourseReview(sv1.id, { courseId, body: 'Sửa', difficulty: 4 })).rejects.toMatchObject({ status: 403, code: 'RESTRICTED' });
    expect((await ctx.prisma.courseReview.findFirstOrThrow()).body).toBe('Hay');
  });

  it('tự chọn câu trả lời của mình hoặc chọn lại cùng câu → không phát answer.accepted, không notify; đổi câu khác thì có', async () => {
    const { sv1, sv2, courseId } = await setup();
    const q = await questions.askQuestion(sv1.id, { courseId, title: 'T', body: 'B' });
    const own = await questions.answer(sv1.id, q.id, 'tự trả lời');
    const other = await questions.answer(sv2.id, q.id, 'bạn trả lời');
    const accepted: AnswerAcceptedEvent[] = [];
    const on = (e: AnswerAcceptedEvent) => accepted.push(e);
    ctx.app.get(EventEmitter2).on(LEARNING_EVENTS.answerAccepted, on);
    try {
      await questions.acceptAnswer(sv1.id, own.id);
      expect((await ctx.prisma.question.findUniqueOrThrow({ where: { id: q.id } })).acceptedAnswerId).toBe(own.id);
      expect(accepted).toHaveLength(0);
      await questions.acceptAnswer(sv1.id, other.id);
      expect(accepted).toEqual([{ answerId: other.id, authorId: sv2.id }]);
      await questions.acceptAnswer(sv1.id, other.id);
      expect(accepted).toHaveLength(1);
      expect(await ctx.prisma.notification.count({ where: { type: 'answer.accepted' } })).toBe(1);
    } finally {
      ctx.app.get(EventEmitter2).off(LEARNING_EVENTS.answerAccepted, on);
    }
  });

  it('createQuestionFromMessage gọi lại → trả về câu hỏi cũ, không tạo trùng', async () => {
    const { sv1, conv } = await setup();
    const msg = await messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: 'dup', body: 'Hỏi một lần' });
    const a = await chatExport.createQuestionFromMessage(sv1.id, msg.id);
    const b = await chatExport.createQuestionFromMessage(sv1.id, msg.id);
    expect(b.id).toBe(a.id);
    expect(await ctx.prisma.question.count()).toBe(1);
  });

  it('đưa tin của người khác thành câu hỏi → 403; tin của mình → Question có sourceMessageId', async () => {
    const { sv1, sv2, conv, courseId } = await setup();
    const msg = await messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: 'm1', body: 'Làm sao tính tích phân này?\nChi tiết dòng hai' });
    await expect(chatExport.createQuestionFromMessage(sv2.id, msg.id)).rejects.toMatchObject({ status: 403 });
    const q = await chatExport.createQuestionFromMessage(sv1.id, msg.id);
    const row = await ctx.prisma.question.findUniqueOrThrow({ where: { id: q.id } });
    expect(row).toMatchObject({ courseId, authorId: sv1.id, sourceMessageId: msg.id, title: 'Làm sao tính tích phân này?' });
    expect(row.body).toBe('Làm sao tính tích phân này?\nChi tiết dòng hai');

    const agent = await loginAs(ctx, 'sv1@demo.test');
    const http = await agent.post(`/api/messages/${msg.id}/question`);
    expect(http.status).toBe(201);
    expect(http.body.courseId).toBe(courseId);
    expect((await agent.post(`/api/messages/${NIL}/question`)).status).toBe(404);

    // tin bị ẩn → 404
    await ctx.prisma.message.update({ where: { id: msg.id }, data: { hiddenAt: new Date() } });
    await expect(chatExport.createQuestionFromMessage(sv1.id, msg.id)).rejects.toMatchObject({ status: 404 });
  });

  it('tin không thuộc môn nào (chat riêng) → 422', async () => {
    const { sv1, sv2 } = await setup();
    const dm = await conversations.openDirect(sv1.id, sv2.id, { bypassPolicy: true });
    const msg = await messages.sendMessage(sv1.id, { conversationId: dm.id, clientId: 'd1', body: 'riêng tư' });
    await expect(chatExport.createQuestionFromMessage(sv1.id, msg.id)).rejects.toMatchObject({ status: 422 });
  });

  it('lưu tệp của người khác vào tài liệu → 403; tệp của mình → Document của lớp', async () => {
    const { sv1, sv2, conv, section, courseId } = await setup();
    const att = await ctx.app.get(AttachmentsService).upload(sv1.id, { buffer: PDF, originalname: 'bai-giang.pdf' } as never);
    const msg = await messages.sendMessage(sv1.id, { conversationId: conv.id, clientId: 'f1', body: 'tệp nè', attachmentIds: [att.id] });
    expect(msg.attachments).toHaveLength(1);

    await expect(chatExport.saveAttachmentAsDocument(sv2.id, att.id)).rejects.toMatchObject({ status: 403 });
    expect(await ctx.prisma.document.count()).toBe(0);

    const doc = await chatExport.saveAttachmentAsDocument(sv1.id, att.id);
    const row = await ctx.prisma.document.findUniqueOrThrow({ where: { id: doc.id } });
    expect(row).toMatchObject({ courseId, sectionId: section.id, uploaderId: sv1.id, title: 'bai-giang.pdf', mime: 'application/pdf', visibility: 'SECTION' });
    const src = await ctx.prisma.attachment.findUniqueOrThrow({ where: { id: att.id } });
    expect(row.storageKey).not.toBe(src.storageKey);

    const agent = await loginAs(ctx, 'sv1@demo.test');
    expect((await agent.post(`/api/attachments/${att.id}/document`)).status).toBe(201);
    expect((await agent.post(`/api/attachments/${NIL}/document`)).status).toBe(404);

    // lớp đã lưu trữ → 409 như tải tài liệu thường
    await ctx.prisma.classSection.update({ where: { id: section.id }, data: { status: 'ARCHIVED', archivedAt: new Date() } });
    await expect(chatExport.saveAttachmentAsDocument(sv1.id, att.id)).rejects.toMatchObject({ status: 409 });
  });

  it('chưa học xong mà viết kinh nghiệm → 403; học xong → 201; viết lần hai ghi đè', async () => {
    const { sv1, sv2, section, courseId } = await setup();
    expect(await classes.hasCompletedCourse(sv1.id, courseId)).toBe(false);
    await expect(reviews.writeCourseReview(sv1.id, { courseId, body: 'Hay', difficulty: 3 })).rejects.toMatchObject({ status: 403 });

    await ctx.prisma.classSection.update({ where: { id: section.id }, data: { status: 'ARCHIVED', archivedAt: new Date() } });
    await ctx.prisma.enrollment.updateMany({ where: { userId: sv2.id }, data: { status: 'WITHDRAWN' } });
    expect(await classes.hasCompletedCourse(sv1.id, courseId)).toBe(true);
    expect(await classes.hasCompletedCourse(sv2.id, courseId)).toBe(false);

    const agent = await loginAs(ctx, 'sv1@demo.test');
    const r1 = await agent.post(`/api/courses/${courseId}/reviews`).send({ body: 'Môn hay', difficulty: 3 });
    expect(r1.status).toBe(201);
    const r2 = await agent.post(`/api/courses/${courseId}/reviews`).send({ body: 'Môn khá khó', difficulty: 5 });
    expect(r2.status).toBe(201);
    expect(await ctx.prisma.courseReview.count()).toBe(1);
    expect(await ctx.prisma.courseReview.findFirstOrThrow()).toMatchObject({ body: 'Môn khá khó', difficulty: 5, userId: sv1.id });
    expect((await agent.post(`/api/courses/${courseId}/reviews`).send({ body: 'x', difficulty: 6 })).status).toBe(422);
    expect((await agent.post(`/api/courses/${courseId}/reviews`).send({ body: ' ', difficulty: 2 })).status).toBe(422);

    const list = await agent.get(`/api/courses/${courseId}/reviews`);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ body: 'Môn khá khó', difficulty: 5, author: { id: sv1.id } });
    expect(list.body.nextCursor).toBeNull();
    const status = await agent.get(`/api/courses/${courseId}/reviews/status`);
    expect(status.body).toMatchObject({ completed: true, mine: { difficulty: 5 } });
    const other = await loginAs(ctx, 'sv2@demo.test');
    expect((await other.post(`/api/courses/${courseId}/reviews`).send({ body: 'x', difficulty: 2 })).status).toBe(403);
  });

  it('lớp ARCHIVED → SV ACTIVE nhận notify "course.review_invite"', async () => {
    const { lecturer, sv1, sv2, section } = await setup();
    await ctx.prisma.enrollment.updateMany({ where: { userId: sv2.id }, data: { status: 'WITHDRAWN' } });
    await ctx.prisma.classSection.update({ where: { id: section.id }, data: { status: 'ARCHIVED', archivedAt: new Date() } });
    await ctx.app.get(EventEmitter2).emitAsync(LIFECYCLE_EVENTS.sectionArchived, { sectionId: section.id });
    const rows = await ctx.prisma.notification.findMany({ where: { type: 'course.review_invite' } });
    expect(rows.map((r) => r.userId)).toEqual([sv1.id]);
    expect(rows.some((r) => r.userId === lecturer.id || r.userId === sv2.id)).toBe(false);
    expect(rows[0].payload).toMatchObject({ url: expect.stringContaining(`/courses/${section.courseId}?tab=experience`) });
  });
});

describe('learning: kiểm duyệt câu hỏi, câu trả lời, kinh nghiệm môn', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let questions: QuestionsService;
  let reviews: CourseReviewsService;
  let chatExport: ChatExportService;
  let classes: ClassesService;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
    questions = ctx.app.get(QuestionsService);
    reviews = ctx.app.get(CourseReviewsService);
    chatExport = ctx.app.get(ChatExportService);
    classes = ctx.app.get(ClassesService);
  });
  afterAll(() => ctx.close());
  beforeEach(() => resetDb(ctx.prisma));

  async function world() {
    const gv = await f.user({ role: 'LECTURER', email: 'gv@demo.test', name: 'Giảng Viên' });
    const mod = await f.user({ role: 'MODERATOR', email: 'mod@demo.test', name: 'Điều Hành' });
    const sv1 = await f.user({ email: 'sv1@demo.test', name: 'Sinh Viên Một' });
    const sv2 = await f.user({ email: 'sv2@demo.test', name: 'Sinh Viên Hai' });
    const section = await f.section({ lecturerId: gv.id, status: 'ARCHIVED' });
    await ctx.prisma.classSection.update({ where: { id: section.id }, data: { archivedAt: new Date() } });
    await f.enroll(sv1.id, section.id);
    await f.enroll(sv2.id, section.id);
    return { gv, mod, sv1, sv2, courseId: section.courseId };
  }
  const audits = (action: string) => ctx.prisma.auditLog.findMany({ where: { action } });
  const report = (agent: Awaited<ReturnType<typeof loginAs>>, targetType: string, targetId: string) =>
    agent.post('/api/reports').send({ targetType, targetId, reason: 'Nội dung xúc phạm' });

  it('báo cáo QUESTION → ẩn có nhật ký; câu hỏi biến khỏi danh sách và chi tiết; không trả lời hay báo cáo lại được', async () => {
    const w = await world();
    const q = await questions.askQuestion(w.sv1.id, { courseId: w.courseId, title: 'Câu hỏi xấu', body: 'nội dung xấu' });
    const keep = await questions.askQuestion(w.sv1.id, { courseId: w.courseId, title: 'Câu hỏi tốt', body: 'ok' });
    const sv2 = await loginAs(ctx, 'sv2@demo.test');
    const rep = await report(sv2, 'QUESTION', q.id);
    expect(rep.status).toBe(201);
    expect(rep.body.target).toMatchObject({ summary: expect.stringContaining('Câu hỏi xấu'), authorId: w.sv1.id });

    const mod = await loginAs(ctx, 'mod@demo.test');
    expect((await mod.post(`/api/moderation/reports/${rep.body.id}/hide`).send({})).status).toBe(200);
    expect(await audits('question.hide')).toHaveLength(1);

    const list = await sv2.get(`/api/courses/${w.courseId}/questions`);
    expect(list.body.items.map((i: { id: string }) => i.id)).toEqual([keep.id]);
    expect((await sv2.get(`/api/questions/${q.id}`)).status).toBe(404);
    expect((await sv2.post(`/api/questions/${q.id}/answers`).send({ body: 'trả lời' })).status).toBe(404);
    expect((await report(await loginAs(ctx, 'gv@demo.test'), 'QUESTION', q.id)).status).toBe(404);
  });

  it('báo cáo ANSWER → ẩn có nhật ký; câu trả lời biến khỏi chi tiết câu hỏi và số đếm; không chọn được', async () => {
    const w = await world();
    const q = await questions.askQuestion(w.sv1.id, { courseId: w.courseId, title: 'Hỏi', body: 'gì' });
    const bad = await questions.answer(w.sv2.id, q.id, 'trả lời xấu');
    const good = await questions.answer(w.gv.id, q.id, 'trả lời tốt');
    const sv1 = await loginAs(ctx, 'sv1@demo.test');
    const rep = await report(sv1, 'ANSWER', bad.id);
    expect(rep.status).toBe(201);
    const mod = await loginAs(ctx, 'mod@demo.test');
    expect((await mod.post(`/api/moderation/reports/${rep.body.id}/hide`).send({})).status).toBe(200);
    expect(await audits('answer.hide')).toHaveLength(1);

    const detail = await sv1.get(`/api/questions/${q.id}`);
    expect(detail.body.answers.map((a: { id: string }) => a.id)).toEqual([good.id]);
    expect(detail.body.answerCount).toBe(1);
    expect((await sv1.get(`/api/courses/${w.courseId}/questions`)).body.items[0].answerCount).toBe(1);
    expect((await sv1.post(`/api/answers/${bad.id}/accept`)).status).toBe(404);
  });

  it('báo cáo COURSE_REVIEW → ẩn có nhật ký; biến khỏi danh sách; tác giả không ghi đè lên bài đã bị ẩn', async () => {
    const w = await world();
    const r = await reviews.writeCourseReview(w.sv1.id, { courseId: w.courseId, body: 'Kinh nghiệm xấu', difficulty: 3 });
    await reviews.writeCourseReview(w.sv2.id, { courseId: w.courseId, body: 'Kinh nghiệm tốt', difficulty: 2 });
    const sv2 = await loginAs(ctx, 'sv2@demo.test');
    const rep = await report(sv2, 'COURSE_REVIEW', r.id);
    expect(rep.status).toBe(201);
    const mod = await loginAs(ctx, 'mod@demo.test');
    expect((await mod.post(`/api/moderation/reports/${rep.body.id}/hide`).send({})).status).toBe(200);
    expect(await audits('course_review.hide')).toHaveLength(1);

    const list = await sv2.get(`/api/courses/${w.courseId}/reviews`);
    expect(list.body.items.map((i: { body: string }) => i.body)).toEqual(['Kinh nghiệm tốt']);
    const sv1 = await loginAs(ctx, 'sv1@demo.test');
    expect((await sv1.get(`/api/courses/${w.courseId}/reviews/status`)).body.mine).toBeNull();
    const again = await sv1.post(`/api/courses/${w.courseId}/reviews`).send({ body: 'viết lại', difficulty: 1 });
    expect(again.status).toBe(409);
    expect(again.body.message).toMatch(/\S/);
  });

  it('tác giả xóa câu hỏi, câu trả lời, kinh nghiệm của mình; người khác 403; MOD xóa thì ghi nhật ký', async () => {
    const w = await world();
    const sv1 = await loginAs(ctx, 'sv1@demo.test');
    const sv2 = await loginAs(ctx, 'sv2@demo.test');
    const mod = await loginAs(ctx, 'mod@demo.test');
    const gv = await loginAs(ctx, 'gv@demo.test');

    const q1 = await questions.askQuestion(w.sv1.id, { courseId: w.courseId, title: 'Q1', body: 'b' });
    const q2 = await questions.askQuestion(w.sv1.id, { courseId: w.courseId, title: 'Q2', body: 'b' });
    expect((await sv2.delete(`/api/questions/${q1.id}`)).status).toBe(403);
    expect((await gv.delete(`/api/questions/${q1.id}`)).status).toBe(403);
    expect((await sv1.delete(`/api/questions/${q1.id}`)).status).toBe(200);
    expect((await sv1.get(`/api/questions/${q1.id}`)).status).toBe(404);
    expect((await mod.delete(`/api/questions/${q2.id}`)).status).toBe(200);
    expect((await sv1.delete(`/api/questions/${q2.id}`)).status).toBe(404);
    expect((await audits('question.hide')).map((a) => [a.targetId, a.meta])).toEqual([[q2.id, { via: 'delete' }]]);

    const q3 = await questions.askQuestion(w.sv1.id, { courseId: w.courseId, title: 'Q3', body: 'b' });
    const a1 = await questions.answer(w.sv2.id, q3.id, 'a1');
    const a2 = await questions.answer(w.sv2.id, q3.id, 'a2');
    expect((await sv1.delete(`/api/answers/${a1.id}`)).status).toBe(403);
    expect((await sv2.delete(`/api/answers/${a1.id}`)).status).toBe(200);
    expect((await mod.delete(`/api/answers/${a2.id}`)).status).toBe(200);
    expect((await sv1.get(`/api/questions/${q3.id}`)).body.answers).toEqual([]);
    expect((await audits('answer.hide')).map((a) => a.targetId)).toEqual([a2.id]);

    const r1 = await reviews.writeCourseReview(w.sv1.id, { courseId: w.courseId, body: 'r1', difficulty: 3 });
    const r2 = await reviews.writeCourseReview(w.sv2.id, { courseId: w.courseId, body: 'r2', difficulty: 3 });
    expect((await sv2.delete(`/api/reviews/${r1.id}`)).status).toBe(403);
    expect((await sv1.delete(`/api/reviews/${r1.id}`)).status).toBe(200);
    // tác giả xóa xong viết lại được
    expect((await sv1.post(`/api/courses/${w.courseId}/reviews`).send({ body: 'r1 mới', difficulty: 2 })).status).toBe(201);
    expect((await mod.delete(`/api/reviews/${r2.id}`)).status).toBe(200);
    expect((await audits('course_review.hide')).map((a) => a.targetId)).toEqual([r2.id]);
    const list = await sv1.get(`/api/courses/${w.courseId}/reviews`);
    expect(list.body.items.map((i: { body: string }) => i.body)).toEqual(['r1 mới']);
  });
});
