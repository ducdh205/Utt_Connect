import { fakerVI as faker } from '@faker-js/faker';
import type { PrismaClient } from '../src/generated/prisma/client';
import { toSearch } from '@utt/shared';
import { COURSES, DEM, DEPARTMENTS, HO, LECTURER_COUNT, SECTIONS, SEMESTER, STUDENT_COUNT, TEN } from './seed-data';

/**
 * Seed idempotent: upsert theo khóa tự nhiên (email, mã khoa, mã môn, mã lớp).
 * Dữ liệu hoàn toàn giả, email đuôi @demo.test.
 */
export async function runSeed(prisma: PrismaClient): Promise<void> {
  faker.seed(2026);
  const fakeName = () =>
    [faker.helpers.arrayElement(HO), faker.helpers.arrayElement(DEM), faker.helpers.arrayElement(TEN)].join(' ');

  const dept: Record<string, string> = {};
  for (const d of DEPARTMENTS) {
    dept[d.code] = (
      await prisma.department.upsert({ where: { code: d.code }, update: { name: d.name }, create: d })
    ).id;
  }

  const course: Record<string, string> = {};
  for (const c of COURSES) {
    course[c.code] = (
      await prisma.course.upsert({
        where: { code: c.code },
        update: { name: c.name, departmentId: dept[c.dept] },
        create: { code: c.code, name: c.name, departmentId: dept[c.dept] },
      })
    ).id;
  }

  let semester = await prisma.semester.findFirst({ where: { name: SEMESTER.name } });
  semester ??= await prisma.semester.create({ data: SEMESTER });

  const upsertUser = async (email: string, name: string, role: 'STUDENT' | 'LECTURER' | 'MODERATOR' | 'ADMIN', extra: object = {}) => {
    name = name.normalize('NFC');
    const data = { name, nameSearch: toSearch(name), role, status: 'ACTIVE' as const, ...extra };
    return prisma.user.upsert({ where: { email }, update: data, create: { email, ...data } });
  };

  await upsertUser('admin@demo.test', 'Quản trị viên UTT', 'ADMIN');
  await upsertUser('mod@demo.test', 'Điều hành viên UTT', 'MODERATOR');

  const lecturers: string[] = [];
  for (let i = 1; i <= LECTURER_COUNT; i++) {
    const u = await upsertUser(`gv${i}@demo.test`, `${fakeName()} (GV)`, 'LECTURER', {
      departmentId: dept[i <= 4 ? 'CNTT' : 'KT'],
    });
    lecturers.push(u.id);
  }

  const students: string[] = [];
  for (let i = 1; i <= STUDENT_COUNT; i++) {
    const u = await upsertUser(`sv${i}@demo.test`, fakeName(), 'STUDENT', {
      studentCode: `22${String(i).padStart(5, '0')}`,
      departmentId: dept[i % 4 === 0 ? 'KT' : 'CNTT'],
    });
    students.push(u.id);
  }

  const sections: string[] = [];
  for (const s of SECTIONS) {
    const row = await prisma.classSection.upsert({
      where: { courseId_semesterId_code: { courseId: course[s.course], semesterId: semester.id, code: s.code } },
      update: { lecturerId: lecturers[s.lecturer - 1] },
      create: {
        courseId: course[s.course],
        semesterId: semester.id,
        code: s.code,
        lecturerId: lecturers[s.lecturer - 1],
      },
    });
    sections.push(row.id);
  }

  // Mỗi sinh viên học một lớp theo vòng; 40 sinh viên đầu (gồm sv1, sv2) học thêm lớp đầu của gv1.
  for (let i = 1; i <= STUDENT_COUNT; i++) {
    const wanted = new Set<number>([(i - 1) % SECTIONS.length]);
    if (i <= 40) wanted.add(0);
    for (const idx of wanted) {
      await prisma.enrollment.upsert({
        where: { userId_sectionId: { userId: students[i - 1], sectionId: sections[idx] } },
        update: {},
        create: { userId: students[i - 1], sectionId: sections[idx] },
      });
    }
  }
}
