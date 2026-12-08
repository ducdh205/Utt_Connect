import { createPrisma } from '../src/common/prisma.service';
import { runSeed } from '../prisma/seed';
import { toSearch } from '@utt/shared';
import { HO } from '../prisma/seed-data';
import { resetDb } from './helpers';

describe('seed', () => {
  const prisma = createPrisma(process.env.DATABASE_URL!);
  beforeAll(async () => {
    await resetDb(prisma);
  });
  afterAll(async () => {
    await resetDb(prisma);
    await prisma.$disconnect();
  });

  it('seed hai lần vẫn đúng 120 sinh viên', async () => {
    await runSeed(prisma);
    await runSeed(prisma);
    expect(await prisma.user.count({ where: { role: 'STUDENT' } })).toBe(120);
    expect(await prisma.user.count({ where: { role: 'LECTURER' } })).toBe(5);
    expect(await prisma.user.count({ where: { role: 'MODERATOR' } })).toBe(1);
    expect(await prisma.user.count({ where: { role: 'ADMIN' } })).toBe(1);
    expect(await prisma.classSection.count()).toBe(8);
    expect(await prisma.course.count()).toBe(6);
    expect(await prisma.department.count()).toBe(2);
    expect(await prisma.semester.count()).toBe(1);
  });

  it('sv1 và sv2 cùng một lớp do gv1 dạy', async () => {
    await runSeed(prisma);
    const gv1 = await prisma.user.findUniqueOrThrow({ where: { email: 'gv1@demo.test' } });
    const sectionsOf = async (email: string) =>
      (
        await prisma.enrollment.findMany({
          where: { user: { email }, section: { lecturerId: gv1.id } },
          select: { sectionId: true },
        })
      ).map((e) => e.sectionId);
    const [a, b] = await Promise.all([sectionsOf('sv1@demo.test'), sectionsOf('sv2@demo.test')]);
    expect(a.filter((id) => b.includes(id)).length).toBeGreaterThanOrEqual(1);
  });

  it('có tài khoản cố định và nameSearch không dấu', async () => {
    await runSeed(prisma);
    for (const e of ['admin@demo.test', 'mod@demo.test', 'gv1@demo.test', 'gv5@demo.test', 'sv120@demo.test']) {
      expect(await prisma.user.findUnique({ where: { email: e } })).not.toBeNull();
    }
    const users = await prisma.user.findMany({ select: { nameSearch: true } });
    expect(users.every((u) => u.nameSearch === u.nameSearch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase())).toBe(true);
  });

  it('tên giả theo thứ tự Việt: sv1 có từ đầu là họ; chạy lại seed cập nhật tên cũ', async () => {
    await runSeed(prisma);
    const sv1 = await prisma.user.findUniqueOrThrow({ where: { email: 'sv1@demo.test' } });
    const words = sv1.name.split(' ');
    expect(words.length).toBeGreaterThanOrEqual(2);
    expect(HO).toContain(words[0]);
    const before = sv1.name;
    await prisma.user.update({ where: { email: 'sv1@demo.test' }, data: { name: 'Anh Đào Phạm', nameSearch: 'x' } });
    await runSeed(prisma);
    const after = await prisma.user.findUniqueOrThrow({ where: { email: 'sv1@demo.test' } });
    expect(after.name).toBe(before);
    expect(after.nameSearch).toBe(toSearch(before));
  });

  it('tên giảng viên là tên thuần (không hậu tố GV); chạy lại seed sửa tên cũ có hậu tố', async () => {
    await runSeed(prisma);
    const gv1 = await prisma.user.findUniqueOrThrow({ where: { email: 'gv1@demo.test' } });
    expect(HO).toContain(gv1.name.split(' ')[0]);
    await prisma.user.update({ where: { id: gv1.id }, data: { name: `${gv1.name} (GV)`, nameSearch: toSearch(`${gv1.name} (GV)`) } });
    await runSeed(prisma);
    const fixed = await prisma.user.findUniqueOrThrow({ where: { id: gv1.id } });
    expect(fixed.name).toBe(gv1.name);
    expect(await prisma.user.count({ where: { OR: [{ name: { contains: 'GV' } }, { nameSearch: { contains: 'gv' } }] } })).toBe(0);
  });
});
