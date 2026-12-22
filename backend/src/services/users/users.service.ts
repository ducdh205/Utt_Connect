import { Injectable } from '@nestjs/common';
import { compareVnName, isStaff, toSearch } from '@utt/shared';
import { PrismaService } from '../../config/prisma.service';
import { Prisma, type Role, type User } from '../../generated/prisma/client';
import { unique } from '../../utils/collections';
import { conflict, forbidden, notFound } from '../../utils/errors';
import { OLDEST_FIRST } from '../../utils/pagination';
import { containsPattern } from '../../utils/text';

type Db = Prisma.TransactionClient | PrismaService;

interface NewStudent {
  email: string;
  name: string;
  studentCode: string;
  departmentId?: string | null;
}

interface NewExternalUser {
  email: string;
  name: string;
  role: Role;
  provider: 'google' | 'microsoft';
  providerSubject: string;
}

/** Tài khoản: tra cứu, tạo, duyệt, khóa và đổi vai trò. Hồ sơ và quyền riêng tư nằm ở ProfilesService. */
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findByIds(ids: string[]): Promise<User[]> {
    return this.prisma.user.findMany({ where: { id: { in: ids } } });
  }

  /** Tra nhiều người một lần, trả về theo id. */
  async mapByIds(ids: Iterable<string>): Promise<Map<string, User>> {
    return new Map((await this.findByIds(unique(ids))).map((u) => [u.id, u]));
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  }

  findByStudentCode(studentCode: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { studentCode } });
  }

  findByProviderSubject(provider: string, providerSubject: string): Promise<User | null> {
    return this.prisma.user.findFirst({ where: { provider, providerSubject } });
  }

  /** Người dùng chưa gắn nhà cung cấp, khớp theo email và vai trò (lần đầu đăng nhập). */
  findUnboundByEmail(email: string, role: Role): Promise<User | null> {
    return this.prisma.user.findFirst({ where: { email: email.toLowerCase(), role, providerSubject: null } });
  }

  async departmentExists(id: string): Promise<boolean> {
    return (await this.prisma.department.count({ where: { id } })) > 0;
  }

  /** Ném 403 với `message` nếu người dùng không phải kiểm duyệt viên hoặc quản trị viên. */
  async assertStaff(id: string, message: string): Promise<void> {
    if (!isStaff((await this.findById(id))?.role)) throw forbidden(message);
  }

  /**
   * Quyền xóa nội dung: tác giả xóa của mình (trả false), kiểm duyệt viên xóa của người khác (trả true, người gọi phải
   * ghi nhật ký), còn lại 403 với `message`.
   */
  async actsAsStaff(actorId: string, authorId: string, message: string): Promise<boolean> {
    if (actorId === authorId) return false;
    await this.assertStaff(actorId, message);
    return true;
  }

  /** Sinh viên mới từ danh sách lớp: ACTIVE ngay, chưa gắn nhà cung cấp đăng nhập. Tên lưu NFC. */
  createStudent(input: NewStudent, db: Db = this.prisma): Promise<User> {
    const name = input.name.normalize('NFC');
    return db.user.create({
      data: {
        email: input.email.toLowerCase(),
        name,
        nameSearch: toSearch(name),
        role: 'STUDENT',
        status: 'ACTIVE',
        studentCode: input.studentCode,
        departmentId: input.departmentId ?? null,
      },
    });
  }

  createPending(input: NewExternalUser): Promise<User> {
    return this.prisma.user.create({
      data: {
        email: input.email.toLowerCase(),
        name: input.name.normalize('NFC'),
        nameSearch: toSearch(input.name),
        role: input.role,
        provider: input.provider,
        providerSubject: input.providerSubject,
        status: 'PENDING',
      },
    });
  }

  bindProvider(id: string, provider: string, providerSubject: string): Promise<User> {
    return this.prisma.user.update({ where: { id }, data: { provider, providerSubject } });
  }

  setStudentCode(id: string, studentCode: string, db: Db = this.prisma): Promise<User> {
    return db.user.update({ where: { id }, data: { studentCode } });
  }

  /** Khoa theo mã, tạo nếu chưa có (dùng khi môn mới mà giảng viên chưa thuộc khoa nào). */
  ensureDepartment(code: string, name: string, db: Db = this.prisma) {
    return db.department.upsert({ where: { code }, update: {}, create: { code, name } });
  }

  /** Tài khoản chờ duyệt, cũ nhất trước (quản trị duyệt). */
  listPending(limit = 100): Promise<User[]> {
    return this.prisma.user.findMany({ where: { status: 'PENDING' }, orderBy: OLDEST_FIRST, take: limit });
  }

  /** PENDING → ACTIVE. Không có người dùng → 404; đã duyệt rồi → 409. */
  async activate(id: string): Promise<User> {
    const user = await this.findById(id);
    if (!user) throw notFound('Không tìm thấy người dùng này.');
    const r = await this.prisma.user.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'ACTIVE' } });
    if (r.count === 0) throw conflict('Tài khoản này đã được duyệt.');
    return this.prisma.user.findUniqueOrThrow({ where: { id } });
  }

  async setRole(id: string, role: Role): Promise<User> {
    if (!(await this.findById(id))) throw notFound('Không tìm thấy người dùng này.');
    return this.prisma.user.update({ where: { id }, data: { role } });
  }

  async setStatus(id: string, status: 'ACTIVE' | 'LOCKED'): Promise<void> {
    await this.prisma.user.update({ where: { id }, data: { status } });
  }

  /** Tìm cho trang quản trị: tên không dấu, email (một phần) hoặc mã SV; mọi trạng thái. */
  async searchForAdmin(q: string, opts: { excludeUserId: string; limit: number }) {
    const raw = q.trim();
    const needle = toSearch(raw);
    if (!needle) return [];
    const pattern = containsPattern(needle);
    const byName = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT u."id" FROM "User" u WHERE u."nameSearch" LIKE ${pattern} OR lower(u."email") LIKE ${containsPattern(raw.toLowerCase())}
      LIMIT 500`);
    const rows = await this.prisma.user.findMany({
      where: {
        id: { not: opts.excludeUserId },
        OR: [{ id: { in: byName.map((r) => r.id) } }, { studentCode: { equals: raw, mode: 'insensitive' } }],
      },
      include: { department: { select: { name: true } } },
      take: 200,
    });
    return rows.sort((a, b) => compareVnName(a.name, b.name)).slice(0, opts.limit);
  }
}
