import { Injectable } from '@nestjs/common';
import { compareVnName, toSearch, type PersonDto, type ProfileDto, type UpdateProfileInput } from '@utt/shared';
import { PrismaService } from '../../config/prisma.service';
import { Prisma, type User } from '../../generated/prisma/client';
import { notBlockedWith } from '../../models/block.model';
import { PHOTO_MIMES, UNUSED_ATTACHMENT } from '../../models/chat.model';
import {
  avatarUrlOf,
  IMAGE_INVALID,
  profileSchema,
  settingsSchema,
  toProfile,
  type UserSettingsInput,
} from '../../models/user.model';
import { forbidden, invalid, notFound } from '../../utils/errors';
import { assertClean, containsPattern } from '../../utils/text';
import { parseInput } from '../../utils/validation';
import { ClassesService } from '../classes/classes.service';
import { SafetyService } from '../moderation/safety.service';
import { UsersService } from './users.service';

/** Hồ sơ, tìm người và quyền riêng tư (ai được nhắn tin, ai được xem hồ sơ). */
@Injectable()
export class ProfilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly classes: ClassesService,
    private readonly safety: SafetyService,
  ) {}

  async canMessage(fromId: string, toId: string): Promise<boolean> {
    const to = await this.users.findById(toId);
    if (!to) return false;
    if (await this.safety.isBlocked(fromId, toId)) return false;
    if (await this.classes.teachesStudent(fromId, toId)) return true;
    switch (to.messagePolicy) {
      case 'EVERYONE':
        return true;
      case 'CLASSMATES':
        return this.classes.sharesSection(fromId, toId);
      default:
        return false;
    }
  }

  async canViewProfile(viewerId: string, target: User): Promise<boolean> {
    if (viewerId === target.id || target.profilePolicy === 'EVERYONE') return true;
    if (target.profilePolicy === 'NOBODY') return false;
    return this.classes.sharesSection(viewerId, target.id);
  }

  async getProfile(viewerId: string, id: string) {
    const user = await this.prisma.user.findUnique({ where: { id }, include: { department: true } });
    if (!user || (viewerId !== id && (await this.safety.isBlocked(viewerId, id)))) {
      throw notFound('Không tìm thấy người dùng này.');
    }
    if (!(await this.canViewProfile(viewerId, user))) {
      throw forbidden('Người dùng này không cho phép xem hồ sơ.');
    }
    return toProfile(user);
  }

  /**
   * Đổi giới thiệu, ảnh đại diện, ảnh bìa. Ảnh mới phải là PNG/JPEG do chính người dùng tải lên và chưa dùng ở đâu;
   * ảnh được đánh dấu profileUserId để ai đăng nhập cũng xem được. null bỏ ảnh (ảnh cũ vẫn giữ quyền xem công khai).
   */
  async updateProfile(id: string, input: UpdateProfileInput): Promise<ProfileDto> {
    const { bio, avatarId, coverId } = parseInput(profileSchema, input ?? {});
    assertClean(bio);
    if (avatarId && coverId && avatarId === coverId) throw invalid(IMAGE_INVALID);
    const user = await this.prisma.$transaction(async (tx) => {
      const current = await tx.user.findUniqueOrThrow({ where: { id } });
      for (const imageId of [avatarId, coverId]) {
        if (!imageId || imageId === current.avatarId || imageId === current.coverId) continue;
        const claimed = await tx.attachment.updateMany({
          where: { id: imageId, uploaderId: id, mime: { in: PHOTO_MIMES }, ...UNUSED_ATTACHMENT },
          data: { profileUserId: id },
        });
        if (claimed.count !== 1) throw invalid(IMAGE_INVALID);
      }
      return tx.user.update({
        where: { id },
        data: { bio: bio === undefined ? undefined : bio || null, avatarId, coverId },
        include: { department: true },
      });
    });
    return toProfile(user);
  }

  async updateSettings(id: string, input: UserSettingsInput): Promise<User> {
    const data = parseInput(settingsSchema, input);
    return this.prisma.user.update({ where: { id }, data });
  }

  /**
   * Tìm người (chỉ ACTIVE, trừ chính mình và người chặn nhau với mình): tên (không dấu), mã SV đúng, tên khoa, hoặc
   * nằm trong includeIds (người gọi tra sẵn theo mã lớp). Sắp theo thứ tự tên Việt.
   */
  async searchPeople(
    q: string,
    opts: { viewerId: string; includeIds?: string[]; limit?: number },
  ): Promise<PersonDto[]> {
    const needle = toSearch(q);
    if (!needle) return [];
    const pattern = containsPattern(needle);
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
        id: { not: opts.viewerId },
        ...notBlockedWith(opts.viewerId),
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
      .map((u) => ({
        id: u.id,
        name: u.name,
        role: u.role,
        studentCode: u.studentCode,
        department: u.department?.name ?? null,
        avatarUrl: avatarUrlOf(u),
      }));
  }
}
