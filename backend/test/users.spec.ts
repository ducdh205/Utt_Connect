import { ClassesService } from '../src/services/classes/classes.service';
import { ProfilesService } from '../src/services/users/profiles.service';
import { UsersService } from '../src/services/users/users.service';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

describe('users', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let users: UsersService;
  let profiles: ProfilesService;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
    users = ctx.app.get(UsersService);
    profiles = ctx.app.get(ProfilesService);
  });
  afterAll(() => ctx.close());
  beforeEach(() => resetDb(ctx.prisma));

  it('messagePolicy NOBODY → canMessage false', async () => {
    const a = await f.user();
    const b = await f.user();
    await profiles.updateSettings(b.id, { messagePolicy: 'NOBODY' });
    expect(await profiles.canMessage(a.id, b.id)).toBe(false);
  });

  it('EVERYONE → true', async () => {
    const a = await f.user();
    const b = await f.user();
    expect(await profiles.canMessage(a.id, b.id)).toBe(true);
  });

  it('CLASSMATES chỉ true khi chung lớp, giảng viên dạy luôn nhắn được kể cả NOBODY', async () => {
    const a = await f.user();
    const b = await f.user();
    const lecturer = await f.user({ role: 'LECTURER' });
    await profiles.updateSettings(b.id, { messagePolicy: 'CLASSMATES' });
    expect(await profiles.canMessage(a.id, b.id)).toBe(false);

    const relations = ctx.app.get(ClassesService);
    const shares = jest.spyOn(relations, 'sharesSection').mockImplementation(async (x, y) => x === a.id && y === b.id);
    expect(await profiles.canMessage(a.id, b.id)).toBe(true);
    shares.mockRestore();

    await profiles.updateSettings(b.id, { messagePolicy: 'NOBODY' });
    jest.spyOn(relations, 'teachesStudent').mockImplementation(async (l, s) => l === lecturer.id && s === b.id);
    expect(await profiles.canMessage(lecturer.id, b.id)).toBe(true);
    expect(await profiles.canMessage(a.id, b.id)).toBe(false);
    jest.restoreAllMocks();
  });

  it('CLASSMATES: sinh viên nhắn giảng viên cùng lớp (sharesSection gồm giảng viên) → true; profile cũng nhất quán', async () => {
    const student = await f.user();
    const lecturer = await f.user({ role: 'LECTURER' });
    const target = await profiles.updateSettings(lecturer.id, { messagePolicy: 'CLASSMATES', profilePolicy: 'CLASSMATES' });
    const relations = ctx.app.get(ClassesService);
    const pair = (x: string, y: string) => [x, y].sort().join('|') === [student.id, lecturer.id].sort().join('|');
    jest.spyOn(relations, 'sharesSection').mockImplementation(async (x, y) => pair(x, y));
    expect(await profiles.canMessage(student.id, lecturer.id)).toBe(true);
    expect(await profiles.canViewProfile(student.id, target)).toBe(true);
    jest.restoreAllMocks();
    expect(await profiles.canMessage(student.id, lecturer.id)).toBe(false);
    expect(await profiles.canViewProfile(student.id, target)).toBe(false);
  });

  it('cập nhật quietFrom "25:00" → 422', async () => {
    const a = await f.user();
    await expect(profiles.updateSettings(a.id, { quietFrom: '25:00' })).rejects.toMatchObject({ status: 422 });
    await expect(profiles.updateSettings(a.id, { quietTo: '7:5' })).rejects.toMatchObject({ status: 422 });
  });

  it('lưu giờ yên lặng hợp lệ và cho phép xóa bằng null', async () => {
    const a = await f.user();
    expect(await profiles.updateSettings(a.id, { quietFrom: '22:00', quietTo: '06:30' })).toMatchObject({
      quietFrom: '22:00',
      quietTo: '06:30',
    });
    expect(await profiles.updateSettings(a.id, { quietFrom: null, quietTo: null })).toMatchObject({ quietFrom: null, quietTo: null });
  });

  it('PATCH /api/me/settings: đổi chính sách, và 422 có message tiếng Việt với giờ sai', async () => {
    await f.user({ email: 'sv1@demo.test' });
    const agent = await loginAs(ctx, 'sv1@demo.test');
    const ok = await agent.patch('/api/me/settings').send({ messagePolicy: 'NOBODY', quietFrom: '22:00', quietTo: '06:00' });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ messagePolicy: 'NOBODY', quietFrom: '22:00', quietTo: '06:00' });
    const bad = await agent.patch('/api/me/settings').send({ quietFrom: '25:00' });
    expect(bad.status).toBe(422);
    expect(bad.body).toEqual({ code: 'VALIDATION', message: expect.stringContaining('HH:mm') });
    const badPolicy = await agent.patch('/api/me/settings').send({ messagePolicy: 'ALL' });
    expect(badPolicy.status).toBe(422);
  });

  it('GET /api/users/:id trả tên, vai trò, khoa; 404 khi không có', async () => {
    const dept = await ctx.prisma.department.create({ data: { code: 'CNTT', name: 'Khoa Công nghệ thông tin' } });
    const target = await f.user({ name: 'Nguyễn Văn A' });
    await ctx.prisma.user.update({ where: { id: target.id }, data: { departmentId: dept.id } });
    await f.user({ email: 'sv1@demo.test' });
    const agent = await loginAs(ctx, 'sv1@demo.test');
    const res = await agent.get(`/api/users/${target.id}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: target.id,
      name: 'Nguyễn Văn A',
      role: 'STUDENT',
      department: { id: dept.id, name: 'Khoa Công nghệ thông tin' },
      bio: null,
      avatarUrl: null,
      coverUrl: null,
    });
    const missing = await agent.get('/api/users/khong-co');
    expect(missing.status).toBe(404);
    expect(missing.body).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('profilePolicy NOBODY → người khác 403, chính chủ vẫn xem được', async () => {
    const target = await f.user({ email: 'an@demo.test' });
    await profiles.updateSettings(target.id, { profilePolicy: 'NOBODY' });
    await f.user({ email: 'sv1@demo.test' });
    const other = await loginAs(ctx, 'sv1@demo.test');
    expect((await other.get(`/api/users/${target.id}`)).status).toBe(403);
    const self = await loginAs(ctx, 'an@demo.test');
    expect((await self.get(`/api/users/${target.id}`)).status).toBe(200);
  });
});
