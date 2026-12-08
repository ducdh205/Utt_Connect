import type { PrismaClient, Role, UserStatus } from '../src/generated/prisma/client';
import { toSearch } from '@utt/shared';

let seq = 0;
const next = () => ++seq;

export function makeFactories(prisma: PrismaClient) {
  return {
    async user(o: { role?: Role; email?: string; name?: string; studentCode?: string; status?: UserStatus } = {}) {
      const n = next();
      const name = o.name ?? `Người Dùng ${n}`;
      return prisma.user.create({
        data: {
          email: o.email ?? `user${n}@demo.test`,
          name,
          nameSearch: toSearch(name),
          role: o.role ?? 'STUDENT',
          studentCode: o.studentCode,
          status: o.status ?? 'ACTIVE',
        },
      });
    },
    async section(o: { lecturerId: string; courseId?: string; status?: 'ACTIVE' | 'CLOSING' | 'ARCHIVED' }) {
      const n = next();
      let courseId = o.courseId;
      if (!courseId) {
        const dept = await prisma.department.create({ data: { code: `D${n}`, name: `Khoa ${n}` } });
        courseId = (await prisma.course.create({ data: { code: `C${n}`, name: `Môn ${n}`, departmentId: dept.id } })).id;
      }
      const semester = await prisma.semester.create({
        data: { name: `HK ${n}`, startDate: new Date('2026-09-01'), endDate: new Date('2027-01-15') },
      });
      return prisma.classSection.create({
        data: { courseId, semesterId: semester.id, code: `0${n}`, lecturerId: o.lecturerId, status: o.status ?? 'ACTIVE' },
      });
    },
    enroll(userId: string, sectionId: string, o: { isLeader?: boolean; status?: 'ACTIVE' | 'WITHDRAWN' } = {}) {
      return prisma.enrollment.create({
        data: { userId, sectionId, isLeader: o.isLeader ?? false, status: o.status ?? 'ACTIVE' },
      });
    },
  };
}
