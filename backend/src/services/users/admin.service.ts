import { Injectable } from '@nestjs/common';
import { type AdminStatsDto, type AdminUserDto, type PendingUserDto } from '@utt/shared';
import type { User } from '../../generated/prisma/client';
import { roleSchema } from '../../models/user.model';
import { forbidden, notFound } from '../../utils/errors';
import { parseInput } from '../../utils/validation';
import { SessionService } from '../auth/session.service';
import { ClassesService } from '../classes/classes.service';
import { ReportsService } from '../moderation/reports.service';
import { SafetyService } from '../moderation/safety.service';
import { PushService } from '../notifications/push.service';
import { UsersService } from './users.service';

@Injectable()
export class AdminService {
  constructor(
    private readonly users: UsersService,
    private readonly classes: ClassesService,
    private readonly reports: ReportsService,
    private readonly safety: SafetyService,
    private readonly sessions: SessionService,
    private readonly push: PushService,
  ) {}

  async stats(): Promise<AdminStatsDto> {
    const [weeklyActiveUsers, sections, pendingReports] = await Promise.all([
      this.safety.weeklyActiveUsers(),
      this.classes.countOpenSections(),
      this.reports.countOpen(),
    ]);
    return { weeklyActiveUsers, sections, pendingReports };
  }

  async pendingUsers(): Promise<{ items: PendingUserDto[]; nextCursor: null }> {
    const rows = await this.users.listPending();
    return {
      items: rows.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        createdAt: u.createdAt.toISOString(),
      })),
      nextCursor: null,
    };
  }

  async approve(actorId: string, userId: string): Promise<void> {
    const user = await this.users.activate(userId);
    await this.safety.audit(actorId, 'user.approve', 'User', user.id, { role: user.role });
  }

  async changeRole(actorId: string, userId: string, role: unknown): Promise<{ id: string; role: string }> {
    const newRole = parseInput(roleSchema, role);
    if (userId === actorId) throw forbidden('Bạn không thể tự đổi vai trò của chính mình.');
    const before = await this.findUser(userId);
    if (before.role !== newRole) {
      await this.users.setRole(userId, newRole);
      await this.safety.audit(actorId, 'user.role_change', 'User', userId, { from: before.role, to: newRole });
    }
    return { id: userId, role: newRole };
  }

  /** Tìm theo tên (không dấu), email hoặc mã SV; gồm cả tài khoản chờ duyệt và đã khóa. */
  async searchUsers(actorId: string, q: string): Promise<{ items: AdminUserDto[] }> {
    const rows = await this.users.searchForAdmin(q, { excludeUserId: actorId, limit: 50 });
    return {
      items: rows.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        status: u.status,
        studentCode: u.studentCode,
        department: u.department?.name ?? null,
        createdAt: u.createdAt.toISOString(),
      })),
    };
  }

  /** Khóa tài khoản: hủy mọi phiên (kể cả socket đang mở) và thông báo đẩy, không đăng nhập lại được cho tới khi mở khóa. */
  async lock(actorId: string, userId: string, reason?: string): Promise<void> {
    if (userId === actorId) throw forbidden('Bạn không thể tự khóa tài khoản của mình.');
    const target = await this.findUser(userId);
    if (target.role === 'ADMIN') throw forbidden('Không khóa được tài khoản quản trị viên. Hãy đổi vai trò trước.');
    if (target.status === 'LOCKED') return;
    await this.users.setStatus(userId, 'LOCKED');
    await this.sessions.destroyAllFor(userId);
    await this.push.removeAll(userId);
    await this.safety.audit(actorId, 'user.lock', 'User', userId, {
      from: target.status,
      ...(reason?.trim() && { reason: reason.trim().slice(0, 500) }),
    });
  }

  async unlock(actorId: string, userId: string): Promise<void> {
    const target = await this.findUser(userId);
    if (target.status !== 'LOCKED') return;
    await this.users.setStatus(userId, 'ACTIVE');
    await this.safety.audit(actorId, 'user.unlock', 'User', userId);
  }

  private async findUser(id: string): Promise<User> {
    const user = await this.users.findById(id);
    if (!user) throw notFound('Không tìm thấy người dùng này.');
    return user;
  }
}
