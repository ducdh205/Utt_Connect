import { Injectable } from '@nestjs/common';
import type { DeviceDto } from '@utt/shared';
import { deviceName } from '../../utils/device-name';
import { conflict, notFound } from '../../utils/errors';
import { PushService } from '../notifications/push.service';
import { type Session, SessionService, type SessionUser } from './session.service';

/** Các máy đang đăng nhập của một người: xem, đăng xuất từng máy hoặc mọi máy khác. */
@Injectable()
export class DevicesService {
  constructor(
    private readonly sessions: SessionService,
    private readonly push: PushService,
  ) {}

  /** Máy này đứng đầu, rồi tới máy mới dùng nhất. */
  async list(user: SessionUser, userAgent?: string): Promise<DeviceDto[]> {
    const lastUsed = (s: Session) => (s.sid === user.sid ? Infinity : (s.lastSeenAt?.getTime() ?? 0));
    const sessions = (await this.sessions.list(user.id)).sort((a, b) => lastUsed(b) - lastUsed(a));
    return sessions.map((s) => {
      const current = s.sid === user.sid;
      // Máy này đang dùng ngay lúc này, dù lần ghi gần nhất đã lâu hoặc chưa có.
      const seen = current ? new Date() : s.lastSeenAt;
      return {
        id: s.id,
        name: current ? deviceName(userAgent) : s.name,
        createdAt: s.createdAt?.toISOString() ?? null,
        lastSeenAt: seen?.toISOString() ?? null,
        current,
      };
    });
  }

  async logout(user: SessionUser, deviceId: string): Promise<void> {
    const target = (await this.sessions.list(user.id)).find((s) => s.id === deviceId);
    if (!target) throw notFound('Máy này đã đăng xuất.');
    if (target.sid === user.sid) throw conflict('Hãy dùng nút Đăng xuất.');
    await this.end(user.id, [target]);
  }

  async logoutOthers(user: SessionUser): Promise<void> {
    await this.end(
      user.id,
      (await this.sessions.list(user.id)).filter((s) => s.sid !== user.sid),
    );
  }

  private async end(userId: string, targets: Session[]): Promise<void> {
    for (const s of targets) await this.sessions.destroy(s.sid);
    // Phiên có từ trước khi cập nhật: không biết đăng ký đẩy cũ nào là của nó, nên ngưng mọi đăng ký chưa gắn phiên.
    if (targets.some((s) => !s.createdAt)) await this.push.endUnbound(userId);
  }
}
