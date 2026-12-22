import { EventEmitter2 } from '@nestjs/event-emitter';
import { toSearch } from '@utt/shared';
import { ClassesService } from '../src/services/classes/classes.service';
import { RosterApplyService } from '../src/services/classes/roster-apply.service';
import { RosterPreviewService } from '../src/services/classes/roster-preview.service';
import { SafetyService } from '../src/services/moderation/safety.service';
import { ProfilesService } from '../src/services/users/profiles.service';
import { UsersService } from '../src/services/users/users.service';
import { AppError } from '../src/utils/errors';
import { makeFactories } from './factories';
import { xlsx } from './fixtures/xlsx';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

type Row = Record<string, string | number>;

describe('roster', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let rosterPreview: RosterPreviewService;
  let rosterApply: RosterApplyService;
  let classes: ClassesService;
  let admin: { id: string };
  let gv1: { id: string };

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
    rosterPreview = ctx.app.get(RosterPreviewService);
    rosterApply = ctx.app.get(RosterApplyService);
    classes = ctx.app.get(ClassesService);
  });
  afterAll(() => ctx.close());

  beforeEach(async () => {
    await resetDb(ctx.prisma);
    await ctx.prisma.semester.create({
      data: { name: 'HK1 2026-2027', startDate: new Date('2026-09-01'), endDate: new Date('2027-01-15') },
    });
    admin = await f.user({ role: 'ADMIN', email: 'admin@demo.test' });
    gv1 = await f.user({ role: 'LECTURER', email: 'gv1@demo.test' });
  });

  const row = (over: Row = {}): Row => ({
    'Mã SV': '0123456789',
    'Họ tên': 'Nguyễn Văn An',
    Email: 'an@demo.test',
    'Mã môn': 'INT1340',
    'Tên môn': 'Nhập môn công nghệ phần mềm',
    'Mã lớp': '01',
    'Email GV': 'gv1@demo.test',
    ...over,
  });
  const six = (): Row[] => [
    row(),
    row({ 'Mã SV': '0123456780', 'Họ tên': 'Trần Thị Bình', Email: 'binh@demo.test' }),
    row({ 'Mã SV': '0123456781', 'Họ tên': 'Lê Văn Cường', Email: 'cuong@demo.test' }),
  ];

  const importFile = async (rows: Row[], opts?: Parameters<typeof xlsx>[1], uploaderId = admin.id) => {
    const preview = await rosterPreview.previewRoster(await xlsx(rows, opts), uploaderId);
    await rosterApply.applyRoster(preview.importId, uploaderId);
    return preview;
  };
  const expectAppError = async (p: Promise<unknown>, status: number, text?: string) => {
    const err = await p.then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).status).toBe(status);
    if (text) expect((err as AppError).message).toContain(text);
  };

  it('nhập cùng tệp lần hai: added, removed rỗng', async () => {
    const first = await importFile(six());
    expect(first.added).toHaveLength(3);
    const second = await rosterPreview.previewRoster(await xlsx(six()), admin.id);
    expect(second.added).toEqual([]);
    expect(second.removed).toEqual([]);
    expect(second.errors).toEqual([]);
    expect(await ctx.prisma.enrollment.count()).toBe(3);
    expect(await ctx.prisma.classSection.count()).toBe(1);
  });

  it('dòng thiếu mã SV → errors[{row: 3, message chứa "Mã SV"}], các dòng khác vẫn vào', async () => {
    const rows = [row(), row({ 'Mã SV': '', Email: 'binh@demo.test' }), row({ 'Mã SV': '0123456781', Email: 'cuong@demo.test' })];
    const preview = await importFile(rows);
    expect(preview.errors).toHaveLength(1);
    expect(preview.errors[0].row).toBe(3);
    expect(preview.errors[0].message).toContain('Mã SV');
    expect(preview.added).toHaveLength(2);
    expect(await ctx.prisma.enrollment.count()).toBe(2);
  });

  it('ô text 0123456789 giữ số 0 đầu', async () => {
    const preview = await importFile([row()]);
    expect(preview.added[0].studentCode).toBe('0123456789');
    const user = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'an@demo.test' } });
    expect(user.studentCode).toBe('0123456789');
    expect(user).toMatchObject({ role: 'STUDENT', status: 'ACTIVE' });
  });

  it('ô số có numFmt "0000000000" vẫn đọc ra 0123456789', async () => {
    const preview = await rosterPreview.previewRoster(await xlsx([row()], { numericCodes: true, numFmt: '0000000000' }), admin.id);
    expect(preview.errors).toEqual([]);
    expect(preview.added[0].studentCode).toBe('0123456789');
  });

  it('ô số kiểu General ngắn hơn 10 chữ số → errors "Mã SV bị mất số 0 đầu, hãy định dạng cột Mã SV là Text"', async () => {
    const preview = await rosterPreview.previewRoster(await xlsx([row()], { numericCodes: true }), admin.id);
    expect(preview.added).toEqual([]);
    expect(preview.errors).toEqual([
      { row: 2, message: 'Mã SV bị mất số 0 đầu, hãy định dạng cột Mã SV là Text' },
    ]);
  });

  it('hai dòng trùng → một Enrollment, dòng trùng báo trong errors', async () => {
    const preview = await importFile([row(), row({ 'Mã SV': '0123456780', Email: 'binh@demo.test' }), row()]);
    expect(preview.added).toHaveLength(2);
    expect(preview.errors).toEqual([{ row: 4, message: 'Dòng trùng với dòng 2, đã bỏ qua' }]);
    expect(await ctx.prisma.enrollment.count()).toBe(2);
  });

  it('rút SV thì isLeader cũng về false', async () => {
    await importFile(six());
    const an = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'an@demo.test' } });
    await ctx.prisma.enrollment.updateMany({ where: { userId: an.id }, data: { isLeader: true } });
    await importFile([six()[1], six()[2]]);
    expect(await ctx.prisma.enrollment.findFirstOrThrow({ where: { userId: an.id } })).toMatchObject({
      status: 'WITHDRAWN',
      isLeader: false,
    });
  });

  it('lỗi trùng khóa trong giao dịch áp dụng → 409 báo dữ liệu đã đổi', async () => {
    const preview = await rosterPreview.previewRoster(await xlsx([row()]), admin.id);
    // Mô phỏng người khác tạo cùng sinh viên sau lúc xem trước: createStudent vấp ràng buộc unique.
    jest.spyOn(ctx.app.get(UsersService), "createStudent").mockRejectedValue(Object.assign(new Error("dup"), { code: "P2002" }));
    await expectAppError(rosterApply.applyRoster(preview.importId, admin.id), 409, 'tải tệp lên lại');
    jest.restoreAllMocks();
    expect((await ctx.prisma.rosterImport.findUniqueOrThrow({ where: { id: preview.importId } })).appliedAt).toBeNull();
  });

  it('thiếu cột Email GV → 422, message chứa "Email GV"', async () => {
    await expectAppError(rosterPreview.previewRoster(await xlsx([row()], { omitColumn: 'Email GV' }), admin.id), 422, 'Email GV');
    const agent = await loginAs(ctx, 'admin@demo.test');
    const res = await agent
      .post('/api/rosters/preview')
      .attach('file', await xlsx([row()], { omitColumn: 'Email GV' }), 'ds.xlsx');
    expect(res.status).toBe(422);
    expect(res.body.message).toContain('Email GV');
  });

  it('bỏ một SV khỏi tệp → WITHDRAWN; lớp không có trong tệp không đổi', async () => {
    await importFile([
      ...six(),
      row({ 'Mã SV': '0123456790', Email: 'dung@demo.test', 'Mã môn': 'MAT1101', 'Tên môn': 'Giải tích 1' }),
    ]);
    // Tệp mới chỉ có lớp INT1340, thiếu Bình.
    const next = [six()[0], six()[2]];
    const preview = await importFile(next);
    expect(preview.removed).toHaveLength(1);
    const binh = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'binh@demo.test' } });
    expect(preview.removed[0].userId).toBe(binh.id);
    const statusOf = async (email: string, course: string) =>
      (
        await ctx.prisma.enrollment.findFirstOrThrow({
          where: { user: { email }, section: { course: { code: course } } },
        })
      ).status;
    expect(await statusOf('binh@demo.test', 'INT1340')).toBe('WITHDRAWN');
    expect(await statusOf('an@demo.test', 'INT1340')).toBe('ACTIVE');
    expect(await statusOf('dung@demo.test', 'MAT1101')).toBe('ACTIVE');
  });

  it('dòng lỗi của một SV không làm SV đó bị rút khỏi lớp', async () => {
    await importFile(six());
    const broken = six();
    broken[1]['Họ tên'] = '';
    const preview = await rosterPreview.previewRoster(await xlsx(broken), admin.id);
    expect(preview.errors).toHaveLength(1);
    expect(preview.removed).toEqual([]);
  });

  it('giảng viên nhập lớp người khác → 403', async () => {
    await f.user({ role: 'LECTURER', email: 'gv2@demo.test' });
    const other = await xlsx([row({ 'Email GV': 'gv2@demo.test' })]);
    await expectAppError(rosterPreview.previewRoster(other, gv1.id), 403);
    const ok = await rosterPreview.previewRoster(await xlsx([row()]), gv1.id);
    expect(ok.errors).toEqual([]);
    expect(ok.added).toHaveLength(1);
  });

  it('sinh viên không được gọi các route rosters (403), chưa đăng nhập 401', async () => {
    await f.user({ email: 'sv1@demo.test' });
    const agent = await loginAs(ctx, 'sv1@demo.test');
    const res = await agent.post('/api/rosters/preview').attach('file', await xlsx([row()]), 'ds.xlsx');
    expect(res.status).toBe(403);
    expect((await ctx.http().get('/api/rosters/template')).status).toBe(401);
  });

  it('tên NFD được lưu NFC, nameSearch đúng', async () => {
    const nfd = '  Đinh   Hoàng Đức '.normalize('NFD');
    await importFile([row({ 'Họ tên': nfd })]);
    const user = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'an@demo.test' } });
    expect(user.name).toBe('Đinh Hoàng Đức'.normalize('NFC'));
    expect(user.name).toBe(user.name.normalize('NFC'));
    expect(user.nameSearch).toBe('dinh hoang duc');
    expect(user.nameSearch).toBe(toSearch(nfd));
  });

  it('email viết hoa và có khoảng trắng → được chuẩn hóa', async () => {
    await importFile([row({ Email: '  An@Demo.TEST ', 'Email GV': ' GV1@demo.test' })]);
    expect(await ctx.prisma.user.count({ where: { email: 'an@demo.test' } })).toBe(1);
    expect(await ctx.prisma.enrollment.count()).toBe(1);
  });

  it('sharesSection true cho sv1-sv2 và sv1-gv1, false cho người lớp khác', async () => {
    await importFile([
      row(),
      row({ 'Mã SV': '0123456780', Email: 'binh@demo.test' }),
      row({ 'Mã SV': '0123456790', Email: 'dung@demo.test', 'Mã môn': 'MAT1101', 'Tên môn': 'Giải tích 1' }),
    ]);
    const id = async (email: string) => (await ctx.prisma.user.findUniqueOrThrow({ where: { email } })).id;
    const [sv1, sv2, sv3] = [await id('an@demo.test'), await id('binh@demo.test'), await id('dung@demo.test')];
    expect(await classes.sharesSection(sv1, sv2)).toBe(true);
    expect(await classes.sharesSection(sv1, gv1.id)).toBe(true);
    expect(await classes.sharesSection(gv1.id, sv1)).toBe(true);
    expect(await classes.sharesSection(sv1, sv3)).toBe(false);
    // Hai sinh viên khác lớp nhưng cùng giảng viên không chung lớp.
    expect(await classes.sharesSection(sv2, sv3)).toBe(false);
    expect(await classes.teachesStudent(gv1.id, sv3)).toBe(true);
    expect(await classes.teachesStudent(sv1, sv2)).toBe(false);
  });

  it('sinh viên đã rút không còn chung lớp, không phải thành viên', async () => {
    await importFile(six());
    await importFile([six()[0]]);
    const binh = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'binh@demo.test' } });
    const section = await ctx.prisma.classSection.findFirstOrThrow();
    expect(await classes.isSectionMember(binh.id, section.id)).toBe(false);
    expect(await classes.sharesSection(binh.id, gv1.id)).toBe(false);
    expect(await classes.teachesStudent(gv1.id, binh.id)).toBe(false);
    expect(await classes.isSectionMember(gv1.id, section.id)).toBe(false);
    expect(await classes.isSectionLecturer(gv1.id, section.id)).toBe(true);
  });

  it('canMessage CLASSMATES: bạn cùng lớp và giảng viên lớp → true; người lạ → false', async () => {
    await importFile(six());
    const users = ctx.app.get(UsersService);
    const profiles = ctx.app.get(ProfilesService);
    const an = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'an@demo.test' } });
    const binh = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'binh@demo.test' } });
    const stranger = await f.user();
    await profiles.updateSettings(binh.id, { messagePolicy: 'CLASSMATES' });
    await profiles.updateSettings(gv1.id, { messagePolicy: 'CLASSMATES' });
    expect(await profiles.canMessage(an.id, binh.id)).toBe(true);
    expect(await profiles.canMessage(an.id, gv1.id)).toBe(true);
    expect(await profiles.canMessage(stranger.id, binh.id)).toBe(false);
    expect(await profiles.canMessage(stranger.id, gv1.id)).toBe(false);
  });

  it('giảng viên nhắn SV lớp mình dạy → true kể cả SV đặt NOBODY', async () => {
    await importFile(six());
    const users = ctx.app.get(UsersService);
    const profiles = ctx.app.get(ProfilesService);
    const an = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'an@demo.test' } });
    await profiles.updateSettings(an.id, { messagePolicy: 'NOBODY' });
    expect(await profiles.canMessage(gv1.id, an.id)).toBe(true);
    const gv2 = await f.user({ role: 'LECTURER' });
    expect(await profiles.canMessage(gv2.id, an.id)).toBe(false);
  });

  it('applyRoster phát roster.applied có sectionIds, importId và removed', async () => {
    const events: unknown[] = [];
    ctx.app.get(EventEmitter2).on('roster.applied', (e: unknown) => events.push(e));
    await importFile(six());
    const preview = await rosterPreview.previewRoster(await xlsx([six()[0]]), admin.id);
    await rosterApply.applyRoster(preview.importId, admin.id);
    const section = await ctx.prisma.classSection.findFirstOrThrow();
    expect(events).toHaveLength(2);
    expect(events[1]).toEqual({ importId: preview.importId, sectionIds: [section.id], removed: preview.removed });
    expect(preview.removed).toHaveLength(2);
  });

  it('áp dụng lần hai cùng importId → 409; importId lạ → 404; người khác áp dụng → 403', async () => {
    const preview = await rosterPreview.previewRoster(await xlsx(six()), gv1.id);
    const other = await f.user({ role: 'LECTURER' });
    await expectAppError(rosterApply.applyRoster(preview.importId, other.id), 403);
    await rosterApply.applyRoster(preview.importId, gv1.id);
    await expectAppError(rosterApply.applyRoster(preview.importId, gv1.id), 409);
    await expectAppError(rosterApply.applyRoster('00000000-0000-4000-8000-000000000000', gv1.id), 404);
  });

  it('không có học kỳ đang mở → 409', async () => {
    ctx.clock.set('2030-01-01T00:00:00Z');
    try {
      await expectAppError(rosterPreview.previewRoster(await xlsx([row()]), admin.id), 409, 'học kỳ');
    } finally {
      ctx.clock.set('2026-12-08T03:00:00Z');
    }
  });

  it('giảng viên chưa có trong hệ thống → errors của dòng đó', async () => {
    const preview = await rosterPreview.previewRoster(await xlsx([row({ 'Email GV': 'khong-co@demo.test' })]), admin.id);
    expect(preview.errors).toHaveLength(1);
    expect(preview.errors[0]).toMatchObject({ row: 2 });
    expect(preview.errors[0].message).toContain('Email GV');
    expect(preview.added).toEqual([]);
  });

  it('tệp không phải xlsx → 422', async () => {
    await expectAppError(rosterPreview.previewRoster(Buffer.from('không phải excel'), admin.id), 422, 'xlsx');
  });

  it('setLeader bởi giảng viên lớp → isLeader true; bởi sinh viên → 403', async () => {
    await importFile(six());
    const an = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'an@demo.test' } });
    const binh = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'binh@demo.test' } });
    const section = await ctx.prisma.classSection.findFirstOrThrow();
    const audits: unknown[][] = [];
    jest.spyOn(ctx.app.get(SafetyService), 'audit').mockImplementation(async (...a) => void audits.push(a));

    await classes.setLeader(gv1.id, section.id, an.id, true);
    expect((await ctx.prisma.enrollment.findFirstOrThrow({ where: { userId: an.id } })).isLeader).toBe(true);
    expect(audits[0].slice(0, 4)).toEqual([gv1.id, 'section.leader', 'ClassSection', section.id]);
    await expectAppError(classes.setLeader(binh.id, section.id, binh.id, true), 403);
    await expectAppError(classes.setLeader(gv1.id, section.id, gv1.id, true), 404);
    jest.restoreAllMocks();

    const agent = await loginAs(ctx, 'gv1@demo.test');
    const res = await agent.patch(`/api/sections/${section.id}/leader`).send({ userId: binh.id, isLeader: true });
    expect(res.status).toBe(200);
    expect((await ctx.prisma.enrollment.findFirstOrThrow({ where: { userId: binh.id } })).isLeader).toBe(true);
  });

  it('GET /api/sections: lớp của tôi; chi tiết chỉ cho thành viên, giảng viên, admin', async () => {
    await importFile(six());
    const outsider = await f.user({ email: 'ngoai@demo.test' });
    const section = await ctx.prisma.classSection.findFirstOrThrow();

    const sv = await loginAs(ctx, 'an@demo.test');
    const mine = await sv.get('/api/sections');
    expect(mine.status).toBe(200);
    expect(mine.body.nextCursor).toBeNull();
    expect(mine.body.items).toHaveLength(1);
    expect(mine.body.items[0]).toMatchObject({
      id: section.id,
      code: '01',
      studentCount: 3,
      course: { code: 'INT1340', name: 'Nhập môn công nghệ phần mềm' },
      lecturer: { id: gv1.id },
    });
    expect((await sv.get(`/api/sections/${section.id}`)).status).toBe(200);

    const lecturer = await loginAs(ctx, 'gv1@demo.test');
    expect((await lecturer.get('/api/sections')).body.items).toHaveLength(1);
    const detail = await lecturer.get(`/api/sections/${section.id}`);
    expect(detail.body.members).toHaveLength(3);

    const out = await loginAs(ctx, outsider.email);
    expect((await out.get('/api/sections')).body.items).toEqual([]);
    expect((await out.get(`/api/sections/${section.id}`)).status).toBe(403);
    expect((await out.get('/api/sections/00000000-0000-4000-8000-000000000000')).status).toBe(404);
  });

  it('GET /api/rosters/template trả tệp xlsx; luồng HTTP preview → apply', async () => {
    const agent = await loginAs(ctx, 'admin@demo.test');
    const tpl = await agent.get('/api/rosters/template').buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(tpl.status).toBe(200);
    expect(tpl.headers['content-type']).toContain('spreadsheetml');
    expect((tpl.body as Buffer).subarray(0, 2).toString()).toBe('PK');

    const preview = await agent.post('/api/rosters/preview').attach('file', await xlsx(six()), 'ds.xlsx');
    expect(preview.status).toBe(201);
    expect(preview.body.added).toHaveLength(3);
    expect(preview.body.sections).toEqual([
      expect.objectContaining({ courseCode: 'INT1340', code: '01', lecturerEmail: 'gv1@demo.test', studentCount: 3, isNew: true }),
    ]);
    const apply = await agent.post(`/api/rosters/${preview.body.importId}/apply`);
    expect(apply.status).toBe(200);
    expect((await agent.post(`/api/rosters/${preview.body.importId}/apply`)).status).toBe(409);
  });
});
