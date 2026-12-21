import { Inject, Injectable } from '@nestjs/common';
import { BIO_MAX, attachmentUrl, compareVnName, isStaff, toSearch, type PersonDto, type ProfileDto, type UpdateProfileInput } from '@utt/shared';
import { z } from 'zod';
import { PrismaService } from '../common/prisma.service';
import { AppError } from '../common/errors';
import { assertClean } from '../common/text';
import { escapeLike } from '../common/sql';
import { parseInput } from '../common/validation';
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

const PROFILE_IMAGE_MIMES = new Set(['image/png', 'image/jpeg']);
const IMAGE_MSG = 'Ảnh không hợp lệ: chỉ nhận ảnh PNG hoặc JPEG do bạn tải lên và chưa dùng.';
const profileSchema = z.object({
  bio: z
    .string({ error: 'Giới thiệu không hợp lệ.' })
    .trim()
    .max(BIO_MAX, `Giới thiệu tối đa ${BIO_MAX} ký tự.`)
    .nullable()
    .optional(),
  avatarId: z.string({ error: IMAGE_MSG }).min(1, IMAGE_MSG).nullable().optional(),
  coverId: z.string({ error: IMAGE_MSG }).min(1, IMAGE_MSG).nullable().optional(),
});

/** Ảnh đại diện của người dùng, null nếu chưa đặt. */
export const avatarUrlOf = (u: { avatarId: string | null }): string | null => (u.avatarId ? attachmentUrl(u.avatarId) : null);

interface NewExternalUser {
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

  /** Ném 403 với `message` nếu người dùng không phải kiểm duyệt viên hoặc quản trị viên. */
  async assertStaff(id: string, message: string): Promise<void> {
    if (!isStaff((await this.findById(id))?.role)) throw new AppError(403, 'FORBIDDEN', message);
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
      .map((u) => ({ id: u.id, name: u.name, role: u.role, studentCode: u.studentCode, department: u.department?.name ?? null, avatarUrl: avatarUrlOf(u) }));
  }

  /** Tìm cho trang quản trị: tên không dấu, email (một phần) hoặc mã SV; mọi trạng thái. */
  async searchForAdmin(q: string, opts: { excludeUserId: string; limit: number }) {
    const raw = q.trim();
    const needle = toSearch(raw);
    if (!needle) return [];
    const pattern = `%${escapeLike(needle)}%`;
    const byName = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT u."id" FROM "User" u WHERE u."nameSearch" LIKE ${pattern} OR lower(u."email") LIKE ${`%${escapeLike(raw.toLowerCase())}%`}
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

  async setStatus(id: string, status: 'ACTIVE' | 'LOCKED'): Promise<void> {
    await this.prisma.user.update({ where: { id }, data: { status } });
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
    const data = parseInput(settingsSchema, input);
    return this.prisma.user.update({ where: { id }, data });
  }

  async getProfile(viewerId: string, id: string) {
    const user = await this.prisma.user.findUnique({ where: { id }, include: { department: true } });
    if (!user || (viewerId !== id && (await this.safety.isBlocked(viewerId, id)))) {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng này.');
    }
    if (!(await this.canViewProfile(viewerId, user))) {
      throw new AppError(403, 'FORBIDDEN', 'Người dùng này không cho phép xem hồ sơ.');
    }
    return this.toProfile(user);
  }

  toProfile(user: User & { department: { id: string; name: string } | null }): ProfileDto {
    return {
      id: user.id,
      name: user.name,
      role: user.role,
      department: user.department ? { id: user.department.id, name: user.department.name } : null,
      bio: user.bio,
      avatarUrl: avatarUrlOf(user),
      coverUrl: user.coverId ? attachmentUrl(user.coverId) : null,
    };
  }

  /**
   * Đổi giới thiệu, ảnh đại diện, ảnh bìa. Ảnh mới phải là PNG/JPEG do chính người dùng tải lên và chưa dùng ở đâu;
   * ảnh được đánh dấu profileUserId để ai đăng nhập cũng xem được. null bỏ ảnh (ảnh cũ vẫn giữ quyền xem công khai).
   */
  async updateProfile(id: string, input: UpdateProfileInput): Promise<ProfileDto> {
    const { bio, avatarId, coverId } = parseInput(profileSchema, input ?? {});
    assertClean(bio);
    if (avatarId && coverId && avatarId === coverId) throw new AppError(422, 'VALIDATION', IMAGE_MSG);
    const user = await this.prisma.$transaction(async (tx) => {
      const current = await tx.user.findUniqueOrThrow({ where: { id } });
      for (const imageId of [avatarId, coverId]) {
        if (!imageId || imageId === current.avatarId || imageId === current.coverId) continue;
        const att = await tx.attachment.findUnique({ where: { id: imageId } });
        if (!att || att.uploaderId !== id || !PROFILE_IMAGE_MIMES.has(att.mime)) throw new AppError(422, 'VALIDATION', IMAGE_MSG);
        const claimed = await tx.attachment.updateMany({
          where: { id: imageId, uploaderId: id, messageId: null, postId: null, listingId: null, profileUserId: null },
          data: { profileUserId: id },
        });
        if (claimed.count !== 1) throw new AppError(422, 'VALIDATION', IMAGE_MSG);
      }
      return tx.user.update({
        where: { id },
        data: {
          ...(bio !== undefined ? { bio: bio || null } : {}),
          ...(avatarId !== undefined ? { avatarId } : {}),
          ...(coverId !== undefined ? { coverId } : {}),
        },
        include: { department: true },
      });
    });
    return this.toProfile(user);
  }
}
