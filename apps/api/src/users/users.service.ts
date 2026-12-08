import { Inject, Injectable } from '@nestjs/common';
import { toSearch } from '@utt/shared';
import { z } from 'zod';
import { PrismaService } from '../common/prisma.service';
import { AppError } from '../common/errors';
import type { Role, User } from '../generated/prisma/client';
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
  ) {}

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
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
        name: input.name,
        nameSearch: toSearch(input.name),
        role: input.role,
        provider: input.provider,
        providerSubject: input.providerSubject,
        status: 'PENDING',
      },
    });
  }

  async canMessage(fromId: string, toId: string): Promise<boolean> {
    const to = await this.findById(toId);
    if (!to) return false;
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
    return (
      (await this.relations.sharesSection(viewerId, target.id)) ||
      (await this.relations.teachesStudent(viewerId, target.id)) ||
      (await this.relations.teachesStudent(target.id, viewerId))
    );
  }

  async updateSettings(id: string, input: UserSettingsInput): Promise<User> {
    const parsed = settingsSchema.safeParse(input);
    if (!parsed.success) throw new AppError(422, 'VALIDATION', parsed.error.issues[0].message);
    return this.prisma.user.update({ where: { id }, data: parsed.data });
  }

  async getProfile(viewerId: string, id: string) {
    const user = await this.prisma.user.findUnique({ where: { id }, include: { department: true } });
    if (!user) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng này.');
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
