import { EventEmitter2 } from '@nestjs/event-emitter';
import { DOCUMENT_EVENTS } from '@utt/shared';
import JSZip from 'jszip';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { StorageService } from '../src/config/storage.service';
import { DocumentsService } from '../src/services/documents/documents.service';
import { sniffDocumentMime } from '../src/utils/document-mime';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

const fx = (n: string) => readFileSync(join(__dirname, 'fixtures', n));
const PDF = fx('small.pdf');
const EXE = fx('fake.exe');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');
const NIL = '00000000-0000-4000-8000-000000000000';

async function ooxml(dir: 'word' | 'ppt' | 'xl') {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types/>');
  zip.file(`${dir}/document.xml`, '<x/>');
  return zip.generateAsync({ type: 'nodebuffer' });
}

describe('documents: kho tài liệu', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let docs: DocumentsService;
  let events: EventEmitter2;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
    docs = ctx.app.get(DocumentsService);
    events = ctx.app.get(EventEmitter2);
  });
  afterAll(() => ctx.close());
  beforeEach(() => resetDb(ctx.prisma));

  async function setup() {
    const lecturer = await f.user({ role: 'LECTURER', email: 'gv@demo.test', name: 'Giảng Viên A' });
    const sv1 = await f.user({ email: 'sv1@demo.test', name: 'Sinh Viên Một' });
    const sv2 = await f.user({ email: 'sv2@demo.test', name: 'Sinh Viên Hai' });
    const stranger = await f.user({ email: 'la@demo.test', name: 'Người Lạ' });
    const mod = await f.user({ role: 'MODERATOR', email: 'mod@demo.test', name: 'Mod' });
    const section = await f.section({ lecturerId: lecturer.id });
    await f.enroll(sv1.id, section.id);
    await f.enroll(sv2.id, section.id);
    return { lecturer, sv1, sv2, stranger, mod, section, courseId: section.courseId };
  }

  const upload = (userId: string, courseId: string, sectionId: string | undefined, visibility: 'SECTION' | 'COURSE' = 'SECTION', title = 'Bài giảng 1') =>
    docs.uploadDocument(userId, { courseId, sectionId, title, visibility }, { buffer: PDF, originalname: 'bai1.pdf' });

  it('người ngoài lớp xin url tài liệu SECTION → 403; thành viên xin được và tải đúng nội dung', async () => {
    const { sv1, stranger, section, courseId } = await setup();
    const doc = await upload(sv1.id, courseId, section.id);
    expect(doc.storageKey).toMatch(/^documents\/[0-9a-f-]{36}$/);

    const out = await loginAs(ctx, 'la@demo.test');
    const denied = await out.get(`/api/documents/${doc.id}/url`);
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe('FORBIDDEN');
    expect((await out.get(`/api/documents/${doc.id}/content`)).status).toBe(403);
    expect(await docs.canReadDocument(stranger.id, doc.id)).toBe(false);

    const inn = await loginAs(ctx, 'sv2@demo.test');
    const url = await inn.get(`/api/documents/${doc.id}/url`);
    expect(url.body).toEqual({ url: `/api/documents/${doc.id}/content` });
    const content = await inn.get(`/api/documents/${doc.id}/content`).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(content.status).toBe(200);
    expect(content.headers['content-type']).toContain('application/pdf');
    expect(content.headers['content-disposition']).toMatch(/^inline; filename="/);
    expect(content.headers['content-disposition']).toContain("filename*=UTF-8''B%C3%A0i%20gi%E1%BA%A3ng%201.pdf");
    expect((content.body as Buffer).equals(PDF)).toBe(true);
  });

  it('tài liệu COURSE: mọi người đã đăng nhập đọc được; lớp ARCHIVED không ẩn tài liệu COURSE ở trang môn', async () => {
    const { sv1, stranger, section, courseId } = await setup();
    const open = await upload(sv1.id, courseId, section.id, 'COURSE', 'Công khai');
    const closed = await upload(sv1.id, courseId, section.id, 'SECTION', 'Nội bộ');
    await ctx.prisma.classSection.update({ where: { id: section.id }, data: { status: 'ARCHIVED', archivedAt: new Date() } });

    const out = await loginAs(ctx, 'la@demo.test');
    const list = await out.get(`/api/courses/${courseId}/documents`);
    expect(list.status).toBe(200);
    expect(list.body.nextCursor).toBeNull();
    expect(list.body.items.map((d: { id: string }) => d.id)).toEqual([open.id]);
    expect(list.body.items[0]).toMatchObject({ title: 'Công khai', mime: 'application/pdf', visibility: 'COURSE', avgStars: null, ratingCount: 0 });
    expect(list.body.items[0].uploader).toEqual({ id: sv1.id, name: 'Sinh Viên Một' });
    expect((await out.get(`/api/documents/${open.id}/url`)).status).toBe(200);
    expect(await docs.canReadDocument(stranger.id, closed.id)).toBe(false);

    const member = await loginAs(ctx, 'sv2@demo.test');
    const mine = await member.get(`/api/courses/${courseId}/documents`);
    expect(mine.body.items.map((d: { id: string }) => d.id).sort()).toEqual([open.id, closed.id].sort());
    const only = await member.get(`/api/courses/${courseId}/documents?sectionId=${section.id}`);
    expect(only.body.items).toHaveLength(2);
  });

  it('tệp: .exe đổi tên .pdf → 422; không tệp → 422; >50 MB → 422; docx/pptx/xlsx/png nhận; tiêu đề trống → 422', async () => {
    const { sv1, section, courseId } = await setup();
    const agent = await loginAs(ctx, 'sv1@demo.test');
    const post = (buf: Buffer | null, name: string, extra: Record<string, string> = {}) => {
      let r = agent.post('/api/documents').field('courseId', courseId).field('sectionId', section.id).field('visibility', 'SECTION').field('title', 'T');
      for (const [k, v] of Object.entries(extra)) r = r.field(k, v);
      return buf ? r.attach('file', buf, { filename: name, contentType: 'application/pdf' }) : r;
    };

    const bad = await post(EXE, 'tai-lieu.pdf');
    expect(bad.status).toBe(422);
    expect(bad.body).toEqual({ code: 'VALIDATION', message: 'Loại tệp không được hỗ trợ' });
    expect((await post(null, 'x.pdf')).status).toBe(422);
    expect((await post(PDF, 'a.pdf', { title: '   ' })).status).toBe(422);
    expect((await post(PDF, 'a.pdf', { visibility: 'XYZ' })).status).toBe(422);

    const big = await post(Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(51 * 1024 * 1024)]), 'big.pdf');
    expect(big.status).toBe(422);
    expect(big.body.code).toBe('FILE_TOO_LARGE');

    // zip trơn đổi tên .docx không có word/ → từ chối
    const plain = new JSZip();
    plain.file('a.txt', 'x');
    expect((await post(await plain.generateAsync({ type: 'nodebuffer' }), 'a.docx')).status).toBe(422);

    const expected: [Buffer, string, string][] = [
      [PDF, 'a.pdf', 'application/pdf'],
      [PNG, 'a.png', 'image/png'],
      [await ooxml('word'), 'a.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
      [await ooxml('ppt'), 'a.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
      [await ooxml('xl'), 'a.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    ];
    for (const [buf, name, mime] of expected) {
      const ok = await post(buf, name);
      expect([name, ok.status]).toEqual([name, 201]);
      expect(ok.body).toMatchObject({ mime, title: 'T', visibility: 'SECTION', sectionId: section.id });
    }
    expect(await ctx.prisma.document.count({ where: { uploaderId: sv1.id } })).toBe(5);
  });

  it('chỉ thành viên/giảng viên lớp tải lên lớp đó; sectionId phải thuộc môn; phát document.uploaded', async () => {
    const { lecturer, stranger, sv1, section, courseId } = await setup();
    const other = await f.section({ lecturerId: lecturer.id });
    const seen: string[] = [];
    const on = (e: { documentId: string }) => seen.push(e.documentId);
    events.on(DOCUMENT_EVENTS.uploaded, on);
    try {
      await expect(upload(stranger.id, courseId, section.id)).rejects.toMatchObject({ status: 403 });
      await expect(upload(sv1.id, courseId, other.id)).rejects.toMatchObject({ status: 422 });
      await expect(upload(sv1.id, courseId, undefined, 'COURSE')).rejects.toMatchObject({ status: 403 });
      const d = await upload(lecturer.id, courseId, undefined, 'COURSE');
      expect(d.sectionId).toBeNull();
      const e = await upload(sv1.id, courseId, section.id, 'COURSE');
      expect(seen).toEqual([d.id, e.id]);
    } finally {
      events.off(DOCUMENT_EVENTS.uploaded, on);
    }
  });

  it('đánh giá lần hai ghi đè, vẫn một DocumentRating; 1–5 nguyên; chỉ người đọc được; phát document.rated', async () => {
    const { sv1, sv2, section, courseId } = await setup();
    const doc = await upload(sv1.id, courseId, section.id, 'COURSE');
    const seen: string[] = [];
    const on = (e: { documentId: string }) => seen.push(e.documentId);
    events.on(DOCUMENT_EVENTS.rated, on);
    try {
      const agent = await loginAs(ctx, 'sv2@demo.test');
      expect((await agent.put(`/api/documents/${doc.id}/rating`).send({ stars: 5 })).status).toBe(200);
      const second = await agent.put(`/api/documents/${doc.id}/rating`).send({ stars: 2 });
      expect(second.status).toBe(200);
      expect(await ctx.prisma.documentRating.count({ where: { documentId: doc.id, userId: sv2.id } })).toBe(1);
      expect((await ctx.prisma.documentRating.findFirstOrThrow({ where: { documentId: doc.id } })).stars).toBe(2);
      expect(seen).toHaveLength(2);

      for (const stars of [0, 6, 2.5, '3', null]) {
        expect((await agent.put(`/api/documents/${doc.id}/rating`).send({ stars })).status).toBe(422);
      }
      const list = await agent.get(`/api/courses/${courseId}/documents`);
      expect(list.body.items[0]).toMatchObject({ avgStars: 2, ratingCount: 1, myStars: 2 });

      const priv = await upload(sv1.id, courseId, section.id, 'SECTION', 'Riêng');
      const out = await loginAs(ctx, 'la@demo.test');
      expect((await out.put(`/api/documents/${priv.id}/rating`).send({ stars: 4 })).status).toBe(403);
      expect((await agent.put(`/api/documents/${NIL}/rating`).send({ stars: 4 })).status).toBe(404);
    } finally {
      events.off(DOCUMENT_EVENTS.rated, on);
    }
  });

  it('người tải, giảng viên của môn, MODERATOR gỡ được; SV khác → 403; phát document.removed', async () => {
    const { sv1, sv2, lecturer, mod, section, courseId } = await setup();
    const removed: string[] = [];
    const on = (e: { documentId: string }) => removed.push(e.documentId);
    events.on(DOCUMENT_EVENTS.removed, on);
    try {
      const a = await upload(sv1.id, courseId, section.id);
      const b = await upload(sv1.id, courseId, section.id);
      const c = await upload(sv1.id, courseId, section.id);
      const d = await upload(sv1.id, courseId, section.id);

      const other = await loginAs(ctx, 'sv2@demo.test');
      expect((await other.delete(`/api/documents/${a.id}`)).status).toBe(403);
      expect((await (await loginAs(ctx, 'sv1@demo.test')).delete(`/api/documents/${a.id}`)).status).toBe(200);
      expect((await (await loginAs(ctx, 'gv@demo.test')).delete(`/api/documents/${b.id}`)).status).toBe(200);
      expect((await (await loginAs(ctx, 'mod@demo.test')).delete(`/api/documents/${c.id}`)).status).toBe(200);
      // giảng viên khác (không dạy môn) không gỡ được
      const gv2 = await f.user({ role: 'LECTURER', email: 'gv2@demo.test' });
      await expect(docs.removeDocument(gv2.id, d.id)).rejects.toMatchObject({ status: 403 });
      await docs.removeDocument(lecturer.id, d.id);
      expect(removed).toEqual([a.id, b.id, c.id, d.id]);
      void sv2;
      void mod;
    } finally {
      events.off(DOCUMENT_EVENTS.removed, on);
    }
  });

  it('tài liệu đã gỡ không hiện trong danh sách, xin url → 404', async () => {
    const { sv1, sv2, section, courseId } = await setup();
    const doc = await upload(sv1.id, courseId, section.id, 'COURSE');
    await docs.removeDocument(sv1.id, doc.id);
    const agent = await loginAs(ctx, 'sv2@demo.test');
    expect((await agent.get(`/api/courses/${courseId}/documents`)).body.items).toEqual([]);
    expect((await agent.get(`/api/documents/${doc.id}/url`)).status).toBe(404);
    expect((await agent.get(`/api/documents/${doc.id}/content`)).status).toBe(404);
    expect(await docs.canReadDocument(sv2.id, doc.id)).toBe(false);
    expect((await agent.put(`/api/documents/${doc.id}/rating`).send({ stars: 3 })).status).toBe(404);
    expect((await agent.get('/api/documents/not-a-uuid/url')).status).toBe(404);
  });

  it('setVisibility: chỉ giảng viên của lớp đó (hoặc của môn nếu không có lớp) đổi được', async () => {
    const { sv1, lecturer, section, courseId } = await setup();
    const doc = await upload(sv1.id, courseId, section.id, 'SECTION');
    await expect(docs.setVisibility(sv1.id, doc.id, 'COURSE')).rejects.toMatchObject({ status: 403 });
    const gv2 = await f.user({ role: 'LECTURER', email: 'gv2@demo.test' });
    await expect(docs.setVisibility(gv2.id, doc.id, 'COURSE')).rejects.toMatchObject({ status: 403 });
    expect((await docs.setVisibility(lecturer.id, doc.id, 'COURSE')).visibility).toBe('COURSE');

    const agent = await loginAs(ctx, 'gv@demo.test');
    const r = await agent.patch(`/api/documents/${doc.id}`).send({ visibility: 'SECTION' });
    expect(r.status).toBe(200);
    expect(r.body.visibility).toBe('SECTION');
    expect((await agent.patch(`/api/documents/${doc.id}`).send({ visibility: 'X' })).status).toBe(422);
  });

  it('ghi CSDL lỗi sau khi lưu tệp → xóa đối tượng đã lưu rồi ném lại lỗi', async () => {
    const { sv1, section, courseId } = await setup();
    const storage = ctx.app.get(StorageService);
    const removeSpy = jest.spyOn(storage, 'remove');
    const createSpy = jest.spyOn(ctx.prisma.document, 'create').mockRejectedValueOnce(new Error('db down'));
    try {
      await expect(upload(sv1.id, courseId, section.id)).rejects.toThrow('db down');
      expect(removeSpy).toHaveBeenCalledTimes(1);
      expect(removeSpy.mock.calls[0][0]).toMatch(/^documents\/[0-9a-f-]{36}$/);
    } finally {
      createSpy.mockRestore();
      removeSpy.mockRestore();
    }
  });

  it('tải lên lớp ARCHIVED → 409 CONFLICT', async () => {
    const { sv1, section, courseId } = await setup();
    await ctx.prisma.classSection.update({ where: { id: section.id }, data: { status: 'ARCHIVED', archivedAt: new Date() } });
    const agent = await loginAs(ctx, 'sv1@demo.test');
    const res = await agent
      .post('/api/documents')
      .field('courseId', courseId)
      .field('sectionId', section.id)
      .field('visibility', 'COURSE')
      .field('title', 'T')
      .attach('file', PDF, 'a.pdf');
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ code: 'CONFLICT', message: 'Lớp đã lưu trữ, không thể tải tài liệu lên' });
    expect(await ctx.prisma.document.count({ where: { uploaderId: sv1.id } })).toBe(0);
  });

  it('danh sách có canRemove và canChangeVisibility theo từng người xem; zip quá nhiều mục bị từ chối', async () => {
    const { sv1, sv2, section, courseId } = await setup();
    await f.user({ role: 'LECTURER', email: 'gv2@demo.test' });
    const doc = await upload(sv1.id, courseId, section.id, 'COURSE');
    const flags = async (email: string) => {
      const r = await (await loginAs(ctx, email)).get(`/api/courses/${courseId}/documents`);
      const { canRemove, canChangeVisibility } = r.body.items[0];
      return { canRemove, canChangeVisibility };
    };
    expect(await flags('sv1@demo.test')).toEqual({ canRemove: true, canChangeVisibility: false });
    expect(await flags('sv2@demo.test')).toEqual({ canRemove: false, canChangeVisibility: false });
    expect(await flags('gv@demo.test')).toEqual({ canRemove: true, canChangeVisibility: true });
    expect(await flags('mod@demo.test')).toEqual({ canRemove: true, canChangeVisibility: false });
    expect(await flags('gv2@demo.test')).toEqual({ canRemove: false, canChangeVisibility: false });
    void sv2;
    void doc;

    const many = new JSZip();
    many.file('[Content_Types].xml', '<Types/>');
    many.file('word/document.xml', '<x/>');
    for (let i = 0; i < 10_000; i++) many.file(`junk/${i}.txt`, '');
    await expect(sniffDocumentMime(await many.generateAsync({ type: 'nodebuffer' }))).resolves.toBeNull();
  });

  it('id môn không hợp lệ ở danh sách tài liệu → 404 "Không tìm thấy môn học này."', async () => {
    await setup();
    const r = await (await loginAs(ctx, 'sv1@demo.test')).get('/api/courses/not-a-uuid/documents');
    expect(r.status).toBe(404);
    expect(r.body.message).toBe('Không tìm thấy môn học này.');
  });

  it('GET /api/courses/:id trả {id, code, name}; không có → 404', async () => {
    const { courseId } = await setup();
    const agent = await loginAs(ctx, 'sv1@demo.test');
    const r = await agent.get(`/api/courses/${courseId}`);
    expect(r.status).toBe(200);
    expect(Object.keys(r.body).sort()).toEqual(['code', 'id', 'name']);
    expect((await agent.get(`/api/courses/${NIL}`)).status).toBe(404);
    expect((await ctx.http().get(`/api/courses/${courseId}`)).status).toBe(401);
  });
});
