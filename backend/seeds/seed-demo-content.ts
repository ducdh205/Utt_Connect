import type { INestApplicationContext } from '@nestjs/common';
import type { Topic } from '@utt/shared';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import PDFDocument from 'pdfkit';
import { CLOCK, type Clock } from '../src/config/clock';
import { PrismaService } from '../src/config/prisma.service';
import { dayOf } from '../src/models/community.model';
import { IngestProcessor } from '../src/services/ai/ingest.processor';
import { AttachmentsService } from '../src/services/chat/attachments.service';
import { MembershipService } from '../src/services/chat/membership.service';
import { MessagesService } from '../src/services/chat/messages.service';
import { ClassesService } from '../src/services/classes/classes.service';
import { CommunityPostsService } from '../src/services/community/community-posts.service';
import { CommunitySavesService } from '../src/services/community/community-saves.service';
import { DocumentsService } from '../src/services/documents/documents.service';
import { EventsService } from '../src/services/feed/events.service';
import { PagesService } from '../src/services/feed/pages.service';
import { PostsService } from '../src/services/feed/posts.service';
import { GroupMembersService } from '../src/services/groups/group-members.service';
import { GroupPostsService } from '../src/services/groups/group-posts.service';
import { SocialGroupsService } from '../src/services/groups/social-groups.service';
import { ListingsService } from '../src/services/market/listings.service';
import { BlocksService } from '../src/services/moderation/blocks.service';
import { VN_OFFSET_MS } from '../src/utils/time';
import { SECTIONS } from './seed-data';
import {
  BAD_POST_BODY,
  BAD_POST_MARKER,
  BLOCKED_BY_SV1,
  CHAT_BY_COURSE,
  CHAT_GENERIC,
  COMMUNITY_POSTS,
  DOCS,
  GROUPS,
  LISTINGS,
  PAGE,
  PAGE_EVENTS,
  PAGE_POST,
  POSTS,
  type DemoDoc,
} from './seed-demo-content-data';

export { BAD_POST_MARKER };

const DAY = 86_400_000;
/** Số tin nhắn từng lớp (theo thứ tự SECTIONS), tổng 200. Lớp đầu (sv1, sv2, gv1 cùng học) nhiều nhất. */
const MESSAGES_PER_SECTION = [70, 40, 30, 25, 15, 10, 5, 5];
/** Font có đủ dấu tiếng Việt: bản chép sẵn trong repo, không có thì tìm DejaVu của hệ thống. */
const FONT_CANDIDATES = [
  resolve(__dirname, 'fonts/DejaVuSans.ttf'),
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  '/usr/share/fonts/dejavu/DejaVuSans.ttf',
];

/** Bộ sinh số giả ngẫu nhiên cố định (mulberry32) để seed cho kết quả giống nhau mỗi lần. */
function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bỏ dấu nếu không tìm thấy font Unicode (font mặc định của pdfkit không có dấu tiếng Việt). */
const stripMarks = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');

function makePdf(doc: Pick<DemoDoc, 'title' | 'paragraphs'>): Promise<Buffer> {
  const font = FONT_CANDIDATES.find((p) => existsSync(p));
  const fix = (s: string) => (font ? s.normalize('NFC') : stripMarks(s));
  return new Promise((resolveBuf, reject) => {
    const pdf = new PDFDocument({ size: 'A5', margin: 40, info: { Title: fix(doc.title), Author: 'UTT Connect (dữ liệu giả)' } });
    const parts: Buffer[] = [];
    pdf.on('data', (c: Buffer) => parts.push(c));
    pdf.on('end', () => resolveBuf(Buffer.concat(parts)));
    pdf.on('error', reject);
    if (font) pdf.font(font);
    pdf.fontSize(16).text(fix(doc.title), { align: 'left' }).moveDown();
    pdf.fontSize(11);
    for (const p of doc.paragraphs) pdf.text(fix(p), { align: 'left', lineGap: 3 }).moveDown(0.6);
    pdf.end();
  });
}

interface ContentSummary {
  posts: number;
  messages: number;
  documents: number;
  listings: number;
  events: number;
  groups: number;
  /** Số bài Cộng đồng vừa thêm, tính cả khi `skipped`. */
  community: number;
  skipped: boolean;
}

/** Hội nhóm cùng thành viên, yêu cầu, lời mời và bài; ngày giờ lùi lại để trông như nhóm đã hoạt động ít lâu. */
async function seedGroups(app: INestApplicationContext, sv: (n: number) => Promise<string>, now: number): Promise<void> {
  const prisma = app.get(PrismaService, { strict: false });
  const groups = app.get(SocialGroupsService, { strict: false });
  const members = app.get(GroupMembersService, { strict: false });
  const posts = app.get(GroupPostsService, { strict: false });
  const founded = new Date(now - 14 * DAY);
  for (const g of GROUPS) {
    const leader = await sv(g.leaderNo);
    const { id } = await groups.create(leader, { name: g.name, visibility: g.visibility, description: g.description, rules: g.rules });
    for (const n of [...(g.deputyNo ? [g.deputyNo] : []), ...g.memberNos]) {
      await members.invite(leader, id, await sv(n));
      await members.join(await sv(n), id);
    }
    if (g.deputyNo) await members.setRole(leader, id, await sv(g.deputyNo), 'DEPUTY');
    for (const n of g.requestNos ?? []) await members.join(await sv(n), id);
    for (const n of g.inviteNos ?? []) await members.invite(leader, id, await sv(n));
    for (const [i, p] of g.posts.entries()) {
      const post = await posts.create(await sv(p.authorNo), id, { topic: p.topic, body: p.body });
      if (i === 0) await posts.pin(leader, id, post.id);
      await prisma.post.update({ where: { id: post.id }, data: { createdAt: new Date(now - p.daysAgo * DAY) } });
    }
    if (g.pending) await groups.update(leader, id, { approvePosts: true });
    for (const p of g.pending ?? []) await posts.create(await sv(p.authorNo), id, { topic: p.topic, body: p.body });
    // Sau khi đăng bài, để sv1 không có sẵn thông báo bài mới chưa đọc.
    if (g.sv1Notify) await members.setNotify(await sv(1), id, { level: g.sv1Notify });
    await prisma.socialGroup.update({ where: { id }, data: { createdAt: founded } });
    await prisma.socialGroupMember.updateMany({ where: { groupId: id, status: 'ACTIVE' }, data: { joinedAt: founded } });
  }
}

/** Bản biên dịch của seed nằm ở `dist-seed`, không kèm ảnh. Mọi lệnh chạy seed đều đứng ở thư mục `backend`. */
const IMAGES = resolve('seeds/images');

/**
 * Bài Cộng đồng, mỗi bài một mã cố định. Đã có mã đó thì bỏ qua, nên chạy lại trên bản đang dùng chỉ thêm bài còn thiếu,
 * không đụng bài người dùng tự đăng hay bài demo họ đã sửa, đã xóa.
 */
async function seedCommunity(app: INestApplicationContext, sv: (n: number) => Promise<string>): Promise<number> {
  const prisma = app.get(PrismaService, { strict: false });
  const attachments = app.get(AttachmentsService, { strict: false });
  const posts = app.get(CommunityPostsService, { strict: false });
  const saves = app.get(CommunitySavesService, { strict: false });
  const now = app.get<Clock>(CLOCK, { strict: false }).now().getTime();
  let added = 0;
  for (const [i, demo] of COMMUNITY_POSTS.entries()) {
    const id = `c0d00000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`;
    if (await prisma.communityPost.findUnique({ where: { id }, select: { id: true } })) continue;
    const { course, lostDaysBefore, photos = [], authorNo, daysAgo, done, savedBySv1, ...fields } = demo;
    const author = await sv(authorNo);
    const createdAt = new Date(now - daysAgo * DAY);
    const photoIds: string[] = [];
    for (const name of photos) {
      const buffer = readFileSync(join(IMAGES, name));
      photoIds.push((await attachments.upload(author, { buffer, originalname: name, size: buffer.length })).id);
    }
    const post = await posts.create(author, {
      ...fields,
      photoIds,
      courseId: course && (await prisma.course.findUniqueOrThrow({ where: { code: course }, select: { id: true } })).id,
      happenedOn: lostDaysBefore && dayOf(new Date(createdAt.getTime() + VN_OFFSET_MS - lostDaysBefore * DAY)),
    });
    await prisma.communityPost.update({ where: { id: post.id }, data: { id, createdAt } });
    if (done) await posts.markDone(author, id);
    if (savedBySv1) await saves.save(await sv(1), id);
    added++;
  }
  return added;
}

/**
 * Seed nội dung cho bản demo (sau `runSeed`): 40 bài, 200 tin nhắn, 15 tài liệu PDF đã nạp cho trợ lý AI,
 * 12 tin bán, 4 hội nhóm, bài Cộng đồng, 1 trang CLB với 2 sự kiện, 1 bài "xấu" cho bước báo cáo. Mọi thứ đi qua service của từng module.
 * Chạy lại khi đã có dữ liệu thì chỉ thêm bài Cộng đồng còn thiếu, phần khác bỏ qua (nhận biết qua sự kiện của trang CLB, tạo sau cùng); lỗi giữa chừng thì chạy `npm run demo:reset`.
 * Tiến trình gọi nên tắt worker nền (NODE_ENV=test) để việc nạp tài liệu chỉ do hàm này làm.
 */
export async function runContentSeed(app: INestApplicationContext): Promise<ContentSummary> {
  const prisma = app.get(PrismaService, { strict: false });
  const userId = async (email: string) => (await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } })).id;
  const sv = (n: number) => userId(`sv${n}@demo.test`);
  if ((await prisma.event.count()) > 0) {
    const community = await seedCommunity(app, sv);
    return { posts: 0, messages: 0, documents: 0, listings: 0, events: 0, groups: 0, community, skipped: true };
  }
  const posts = app.get(PostsService, { strict: false });
  const pages = app.get(PagesService, { strict: false });
  const events = app.get(EventsService, { strict: false });
  const messagesService = app.get(MessagesService, { strict: false });
  const membership = app.get(MembershipService, { strict: false });
  const classes = app.get(ClassesService, { strict: false });
  const docsSvc = app.get(DocumentsService, { strict: false });
  const ingest = app.get(IngestProcessor, { strict: false });
  const listingsService = app.get(ListingsService, { strict: false });
  const rand = rng(2026);
  const now = Date.now();

  // 1. Hội thoại lớp (SECTION và ANNOUNCEMENT) cho mọi lớp đã seed.
  for (const id of await classes.listAllSectionIds()) await membership.syncSectionMembers(id);

  // 2. 38 bài thường, rải trong 12 ngày gần đây (cũ nhất tạo trước).
  const authorNos = [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22];
  const posted: string[] = [];
  for (let i = 0; i < POSTS.length; i++) {
    const [topic, body] = POSTS[POSTS.length - 1 - i];
    const author = i % 9 === 0 ? await userId(`gv${(i % 5) + 1}@demo.test`) : await sv(authorNos[i % authorNos.length]);
    posted.push((await posts.createPost(author, { topic: topic as Topic, body })).id);
  }
  // Bài của trang CLB và bài "xấu" (để bước báo cáo). Bài xấu ở gần đầu bảng tin.
  const admin = await userId('admin@demo.test');
  const clubLead = await sv(5);
  const page = await pages.createPage(admin, PAGE);
  await pages.addPageAdmin(admin, page.id, clubLead);
  posted.push((await pages.createPagePost(clubLead, page.id, { topic: 'EVENT', body: PAGE_POST })).id);
  posted.push((await posts.createPost(await sv(7), { topic: 'LIFE', body: BAD_POST_BODY })).id);
  // posted[0] cũ nhất ... posted[39] mới nhất: rải đều từ 12 ngày trước tới 20 phút trước.
  for (let i = 0; i < posted.length; i++) {
    const t = now - 20 * 60_000 - ((posted.length - 1 - i) / (posted.length - 1)) * (12 * DAY - 20 * 60_000);
    await prisma.post.update({ where: { id: posted[i] }, data: { createdAt: new Date(t) } });
  }

  // 3. 200 tin nhắn trong hội thoại SECTION, thời gian tăng dần từ 10 ngày trước.
  let messages = 0;
  for (let s = 0; s < SECTIONS.length; s++) {
    const def = SECTIONS[s];
    const section = await prisma.classSection.findFirstOrThrow({ where: { code: def.code, course: { code: def.course } }, select: { id: true, lecturerId: true } });
    const conv = await prisma.conversation.findFirstOrThrow({ where: { sectionId: section.id, type: 'SECTION' }, select: { id: true } });
    const members = (await prisma.enrollment.findMany({ where: { sectionId: section.id, status: 'ACTIVE' }, orderBy: { userId: 'asc' }, select: { userId: true } })).map((e) => e.userId);
    const speakers = [...members.slice(0, 12), section.lecturerId];
    const lines = [...CHAT_GENERIC, ...(CHAT_BY_COURSE[def.course] ?? [])];
    const total = MESSAGES_PER_SECTION[s];
    const start = now - 10 * DAY;
    const end = now - 30 * 60_000;
    const ids: string[] = [];
    for (let i = 0; i < total; i++) {
      const line = lines[Math.floor(rand() * lines.length)];
      // Giảng viên nói ít hơn (khoảng 1/8 số tin).
      const sender = i % 8 === 7 ? section.lecturerId : speakers[Math.floor(rand() * (speakers.length - 1))];
      const msg = await messagesService.sendMessage(sender, { conversationId: conv.id, clientId: `seed-${s}-${i}`, body: line });
      ids.push(msg.id);
    }
    for (let i = 0; i < ids.length; i++) {
      const t = start + (i / Math.max(1, total - 1)) * (end - start);
      await prisma.message.update({ where: { id: ids[i] }, data: { createdAt: new Date(t) } });
    }
    messages += total;
  }

  // 4. 15 tài liệu PDF do giảng viên của môn tải lên, rồi nạp ngay cho trợ lý AI (không chờ hàng đợi).
  let documents = 0;
  for (const d of DOCS) {
    const def = SECTIONS.find((x) => x.course === d.course)!;
    const section = await prisma.classSection.findFirstOrThrow({ where: { code: def.code, course: { code: d.course } }, select: { id: true, courseId: true, lecturerId: true } });
    const buffer = await makePdf(d);
    const row = await docsSvc.uploadDocument(
      section.lecturerId,
      { courseId: section.courseId, sectionId: d.visibility === 'SECTION' ? section.id : undefined, title: d.title, visibility: d.visibility },
      { buffer, originalname: `${stripMarks(d.title).replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}.pdf` },
    );
    await ingest.process({ data: { documentId: row.id } });
    documents++;
  }

  // 5. 12 tin bán; giáo trình INT1340 là tin mới nhất (sv2 học INT1340 nên được gợi ý).
  let listings = 0;
  for (const l of LISTINGS) {
    const course = l.course ? await prisma.course.findUniqueOrThrow({ where: { code: l.course }, select: { id: true } }) : null;
    const row = await listingsService.createListing(await sv(l.sellerNo), { title: l.title, price: l.price, category: l.category, courseId: course?.id });
    const createdAt = new Date(now - l.daysAgo * DAY - (l.daysAgo === 0 ? 60 * 60_000 : 0));
    await prisma.listing.update({ where: { id: row.id }, data: { createdAt } });
    listings++;
  }

  // 6. 4 hội nhóm (bài trong nhóm cũ ít nhất hai ngày nên không chen lên đầu bảng tin) và người sv1 đã chặn.
  await seedGroups(app, sv, now);
  await app.get(BlocksService, { strict: false }).block(await sv(1), await sv(BLOCKED_BY_SV1));

  // 7. Bài Cộng đồng.
  const community = await seedCommunity(app, sv);

  // 8. Hai sự kiện của trang CLB, tạo sau cùng nên là dấu hiệu "đã seed xong" của hàm này.
  for (const e of PAGE_EVENTS) {
    await events.createEvent(clubLead, page.id, { title: e.title, place: e.place, startsAt: new Date(now + e.daysFromNow * DAY).toISOString() });
  }

  return { posts: posted.length, messages, documents, listings, events: PAGE_EVENTS.length, groups: GROUPS.length, community, skipped: false };
}
