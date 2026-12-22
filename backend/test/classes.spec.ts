import { ClassesService } from '../src/services/classes/classes.service';
import { AppError } from '../src/utils/errors';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

describe('classes: thành viên và lớp trưởng', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let classes: ClassesService;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
    classes = ctx.app.get(ClassesService);
  });
  afterAll(() => ctx.close());
  beforeEach(() => resetDb(ctx.prisma));

  async function setup() {
    const lecturer = await f.user({ role: 'LECTURER', email: 'gv@demo.test' });
    const admin = await f.user({ role: 'ADMIN', email: 'admin@demo.test' });
    const sv = await f.user({ email: 'sv@demo.test' });
    const sv2 = await f.user({ email: 'sv2@demo.test' });
    await f.user({ email: 'la@demo.test' });
    const section = await f.section({ lecturerId: lecturer.id });
    await f.enroll(sv.id, section.id);
    await f.enroll(sv2.id, section.id);
    return { lecturer, admin, sv, sv2, section };
  }

  it('ADMIN gán lớp trưởng được (service và HTTP); sinh viên gọi → 403', async () => {
    const { admin, sv, sv2, section } = await setup();
    await classes.setLeader(admin.id, section.id, sv.id, true, 'ADMIN');
    expect((await ctx.prisma.enrollment.findFirstOrThrow({ where: { userId: sv.id } })).isLeader).toBe(true);

    const adminAgent = await loginAs(ctx, 'admin@demo.test');
    const on = await adminAgent.patch(`/api/sections/${section.id}/leader`).send({ userId: sv2.id, isLeader: true });
    expect(on.status).toBe(200);
    const off = await adminAgent.patch(`/api/sections/${section.id}/leader`).send({ userId: sv2.id, isLeader: false });
    expect(off.status).toBe(200);
    expect((await ctx.prisma.enrollment.findFirstOrThrow({ where: { userId: sv2.id } })).isLeader).toBe(false);

    const svAgent = await loginAs(ctx, 'sv@demo.test');
    const denied = await svAgent.patch(`/api/sections/${section.id}/leader`).send({ userId: sv.id, isLeader: true });
    expect(denied.status).toBe(403);
    await expect(classes.setLeader(sv.id, section.id, sv.id, true, 'STUDENT')).rejects.toBeInstanceOf(AppError);
  });

  it('GET /sections/:id/members: thành viên, giảng viên, admin thấy kèm isLeader; người ngoài → 403', async () => {
    const { lecturer, sv, section } = await setup();
    await classes.setLeader(lecturer.id, section.id, sv.id, true);
    for (const email of ['sv2@demo.test', 'gv@demo.test', 'admin@demo.test']) {
      const res = await (await loginAs(ctx, email)).get(`/api/sections/${section.id}/members`);
      expect(res.status).toBe(200);
      expect(res.body.nextCursor).toBeNull();
      expect(res.body.items).toHaveLength(2);
      expect(res.body.items.find((m: { id: string }) => m.id === sv.id).isLeader).toBe(true);
    }
    const out = await (await loginAs(ctx, 'la@demo.test')).get(`/api/sections/${section.id}/members`);
    expect(out.status).toBe(403);
  });

  it('members: sắp theo tên trước họ đệm, dù thứ tự chèn khác; không lộ email', async () => {
    const lecturer = await f.user({ role: 'LECTURER', email: 'gv@demo.test' });
    const section = await f.section({ lecturerId: lecturer.id });
    for (const name of ['Lê Chi', 'Trần Thị Bình', 'Nguyễn Văn An']) await f.enroll((await f.user({ name })).id, section.id);
    const res = await (await loginAs(ctx, 'gv@demo.test')).get(`/api/sections/${section.id}/members`);
    expect(res.body.items.map((m: { name: string }) => m.name)).toEqual(['Nguyễn Văn An', 'Trần Thị Bình', 'Lê Chi']);
    expect(Object.keys(res.body.items[0]).sort()).toEqual(['id', 'isLeader', 'name', 'studentCode']);
  });
});
