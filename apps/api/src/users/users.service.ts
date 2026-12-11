import { Inject, Injectable } from '@nestjs/common';
import { compareVnName, toSearch, type PersonDto } from '@utt/shared';
import { z } from 'zod';
import { PrismaService } from '../common/prisma.service';
import { AppError } from '../common/errors';
import { escapeLike } from '../common/sql';
import { Prisma, type Role, type User } from '../generated/prisma/client';
import { SafetyService } from '../moderation/safety.service';
import { SECTION_RELATIONS, type SectionRelations } from './section-relations';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const POLICY_MSG = 'Giá trị cài đặt không hợp lệ.';
const QUIET_MSG = 'Giờ yên lặng phải có dạng HH:mm (ví dụ 22:00).';

const settingsSchema = z.object({
  messagePolicy: z.enum(['EVERYONE', 'CLASSMATES', 'NOBODY'], { error: POLICY_MSG }).optional(),
  profilePolicy: z.enum(['EVERYONE', 'CLASSMATES', 'NOBODY'], { error: POLICY_MSG }).optional(),
  quietFrom: z.string({ error: QUIET_MSG }).regex(HHMM, QUIET_MSG).nullable().optional(),
  quietTo: z.string({ error: QUIET_MSG }).regex(HHMM, QUIET_MSG).nullable().optional(),
});

export type UserSettingsInput = z.input<typeof settingsSchema>;

export interface NewExternalUser {
  email: string;
  name: string;
  role: Role;
  provider: 'google' | 'microsoft';
  providerSubject: string;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(SECTION_RELATIONS) private readonly relations: SectionRelations,
    private readonly safety: SafetyService,
  ) {}

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  }

  async departmentExists(id: string): Promise<boolean> {
    return (await this.prisma.department.count({ where: { id } })) > 0;
  }

  findByIds(ids: string[]): Promise<User[]> {
    return this.prisma.user.findMany({ where: { id: { in: ids } } });
  }

  findByStudentCode(studentCode: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { studentCode } });
  }

  /** Sinh viên mới từ danh sách lớp: ACTIVE ngay, chưa gắn nhà cung cấp đăng nhập. Tên lưu NFC. */
  createStudent(
    input: { email: string; name: string; studentCode: string; departmentId?: string | null },
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<User> {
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

  setStudentCode(id: string, studentCode: string, db: Prisma.TransactionClient | PrismaService = this.prisma): Promise<User> {
    return db.user.update({ where: { id }, data: { studentCode } });
  }

  /** Khoa theo mã, tạo nếu chưa có (dùng khi môn mới mà giảng viên chưa thuộc khoa nào). */
  ensureDepartment(code: string, name: string, db: Prisma.TransactionClient | PrismaService = this.prisma) {
    return db.department.upsert({ where: { code }, update: {}, create: { code, name } });
  }

  findByProviderSubject(provider: string, providerSubject: string): Promise<User | null> {
    return this.prisma.user.findFirst({ where: { provider, providerSubject } });
  }

  /** Người dùng chưa gắn nhà cung cấp, khớp theo email và vai trò (lần đầu đăng nhập). */
  findUnboundByEmail(email: string, role: Role): Promise<User | null> {
    return this.prisma.user.findFirst({ where: { email: email.toLowerCase(), role, providerSubject: null } });
  }

  bindProvider(id: string, provider: string, providerSubject: string): Promise<User> {
    return this.prisma.user.update({ where: { id }, data: { provider, providerSubject } });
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

  /**
   * Tìm người (chỉ ACTIVE, trừ chính mình): tên (không dấu), mã SV đúng, tên khoa, hoặc nằm trong includeIds
   * (người gọi tra sẵn theo mã lớp). Sắp theo thứ tự tên Việt.
   */
  async searchPeople(q: string, opts: { excludeUserId: string; includeIds?: string[]; limit?: number }): Promise<PersonDto[]> {
    const needle = toSearch(q);
    if (!needle) return [];
    const pattern = `%${escapeLike(needle)}%`;
    // Toán tử contains của Prisma không thoát % và _, nên khớp tên và khoa bằng LIKE có tham số trong SQL thô.
    const byNameOrDept = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT u."id" FROM "User" u
      WHERE u."nameSearch" LIKE ${pattern}
         OR u."departmentId" IN (
              SELECT d."id" FROM "Department" d WHERE replace(unaccent(lower(d."name")), 'đ', 'd') LIKE ${pattern})
      LIMIT 500`);
    const rows = await this.prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        id: { not: opts.excludeUserId },
        OR: [
          { id: { in: byNameOrDept.map((r) => r.id) } },
          { studentCode: { equals: q.trim(), mode: 'insensitive' } },
          { id: { in: opts.includeIds ?? [] } },
        ],
      },
      include: { department: { select: { name: true } } },
      take: 200,
    });
    return rows
      .sort((a, b) => compareVnName(a.name, b.name))
      .slice(0, opts.limit ?? 20)
      .map((u) => ({ id: u.id, name: u.name, role: u.role, studentCode: u.studentCode, department: u.department?.name ?? null }));
  }

  /** Tài khoản chờ duyệt, cũ nhất trước (quản trị duyệt). */
  listPending(limit = 100): Promise<User[]> {
    return this.prisma.user.findMany({ where: { status: 'PENDING' }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: limit });
  }

  /** PENDING → ACTIVE. Không có người dùng → 404; đã duyệt rồi → 409. */
  async activate(id: string): Promise<User> {
    const user = await this.findById(id);
    if (!user) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng này.');
    const r = await this.prisma.user.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'ACTIVE' } });
    if (r.count === 0) throw new AppError(409, 'CONFLICT', 'Tài khoản này đã được duyệt.');
    return this.prisma.user.findUniqueOrThrow({ where: { id } });
  }

  async setRole(id: string, role: Role): Promise<User> {
    if (!(await this.findById(id))) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng này.');
    return this.prisma.user.update({ where: { id }, data: { role } });
  }

  async canMessage(fromId: string, toId: string): Promise<boolean> {
    const to = await this.findById(toId);
    if (!to) return false;
    if (await this.safety.isBlocked(fromId, toId)) return false;
    if (await this.relations.teachesStudent(fromId, toId)) return true;
    switch (to.messagePolicy) {
      case 'EVERYONE':
        return true;
      case 'CLASSMATES':
        return this.relations.sharesSection(fromId, toId);
      default:
        return false;
    }
  }

  async canViewProfile(viewerId: string, target: User): Promise<boolean> {
    if (viewerId === target.id || target.profilePolicy === 'EVERYONE') return true;
    if (target.profilePolicy === 'NOBODY') return false;
    return this.relations.sharesSection(viewerId, target.id);
  }

  async updateSettings(id: string, input: UserSettingsInput): Promise<User> {
    const parsed = settingsSchema.safeParse(input);
    if (!parsed.success) throw new AppError(422, 'VALIDATION', parsed.error.issues[0].message);
    return this.prisma.user.update({ where: { id }, data: parsed.data });
  }

  async getProfile(viewerId: string, id: string) {
    const user = await this.prisma.user.findUnique({ where: { id }, include: { department: true } });
    if (!user || (viewerId !== id && (await this.safety.isBlocked(viewerId, id)))) {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng này.');
    }
    if (!(await this.canViewProfile(viewerId, user))) {
      throw new AppError(403, 'FORBIDDEN', 'Người dùng này không cho phép xem hồ sơ.');
    }
    return {
      id: user.id,
      name: user.name,
      role: user.role,
      department: user.department ? { id: user.department.id, name: user.department.name } : null,
    };
  }
}
