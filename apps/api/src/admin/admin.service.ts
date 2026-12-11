import { Injectable } from '@nestjs/common';
import { ROLES, type AdminStatsDto, type PendingUserDto, type PersonDto } from '@utt/shared';
import { z } from 'zod';
import { ClassesService } from '../classes/classes.service';
import { AppError } from '../common/errors';
import { ModerationService } from '../moderation/moderation.service';
import { SafetyService } from '../moderation/safety.service';
import { UsersService } from '../users/users.service';

const roleSchema = z.enum(ROLES, { error: 'Vai trò không hợp lệ.' });

@Injectable()
export class AdminService {
  constructor(
    private readonly users: UsersService,
    private readonly classes: ClassesService,
    private readonly moderation: ModerationService,
    private readonly safety: SafetyService,
  ) {}

  async stats(): Promise<AdminStatsDto> {
    const [weeklyActiveUsers, sections, pendingReports] = await Promise.all([
      this.safety.weeklyActiveUsers(),
      this.classes.countOpenSections(),
      this.moderation.countOpenReports(),
    ]);
    return { weeklyActiveUsers, sections, pendingReports };
  }

  async pendingUsers(): Promise<{ items: PendingUserDto[]; nextCursor: null }> {
    const rows = await this.users.listPending();
    return {
      items: rows.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, createdAt: u.createdAt.toISOString() })),
      nextCursor: null,
    };
  }

  async approve(actorId: string, userId: string): Promise<void> {
    const user = await this.users.activate(userId);
    await this.moderation.audit(actorId, 'user.approve', 'User', user.id, { role: user.role });
  }

  async changeRole(actorId: string, userId: string, role: unknown): Promise<{ id: string; role: string }> {
    const r = roleSchema.safeParse(role);
    if (!r.success) throw new AppError(422, 'VALIDATION', r.error.issues[0].message);
    if (userId === actorId) throw new AppError(403, 'FORBIDDEN', 'Bạn không thể tự đổi vai trò của chính mình.');
    const before = await this.users.findById(userId);
    if (!before) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng này.');
    if (before.role !== r.data) {
      await this.users.setRole(userId, r.data);
      await this.moderation.audit(actorId, 'user.role_change', 'User', userId, { from: before.role, to: r.data });
    }
    return { id: userId, role: r.data };
  }

  searchUsers(actorId: string, q: string): Promise<{ items: PersonDto[] }> {
    return this.users.searchPeople(q, { excludeUserId: actorId, limit: 20 }).then((items) => ({ items }));
  }
}
