import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomBytes } from 'node:crypto';
import { RedisService } from '../../config/redis.service';
import type { Role, UserStatus } from '../../generated/prisma/client';
import { UsersService } from '../users/users.service';

export interface SessionUser {
  id: string;
  role: Role;
  status: UserStatus;
  sid: string;
}

export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
export const AUTH_LOGOUT_EVENT = 'auth.logout';
export interface AuthLogoutEvent {
  userId: string;
  sid: string;
}

const sessKey = (sid: string) => `sess:${sid}`;
const indexKey = (userId: string) => `usess:${userId}`;

/** Phiên lưu trong Redis (`sess:<sid>` → userId). Vai trò và trạng thái đọc lại từ DB để thay đổi có hiệu lực ngay. */
@Injectable()
export class SessionService {
  constructor(
    private readonly redis: RedisService,
    private readonly users: UsersService,
    private readonly events: EventEmitter2,
  ) {}

  async create(userId: string): Promise<string> {
    const sid = randomBytes(32).toString('base64url');
    const r = this.redis.client;
    await r
      .multi()
      .set(sessKey(sid), userId, 'EX', SESSION_TTL_SECONDS)
      .sadd(indexKey(userId), sid)
      .expire(indexKey(userId), SESSION_TTL_SECONDS)
      .exec();
    return sid;
  }

  async get(sid: string): Promise<SessionUser | null> {
    const userId = await this.redis.client.get(sessKey(sid));
    if (!userId) return null;
    const user = await this.users.findById(userId);
    // Tài khoản bị xóa hoặc bị khóa: hủy phiên ngay ở lần dùng kế tiếp (khóa cũng hủy mọi phiên, đây là lớp chặn thứ hai).
    if (!user || user.status === 'LOCKED') {
      await this.destroy(sid);
      return null;
    }
    return { id: user.id, role: user.role, status: user.status, sid };
  }

  /** Số giây còn lại của phiên (để socket tự ngắt đúng lúc hết hạn); null nếu không còn phiên. */
  async ttlSeconds(sid: string): Promise<number | null> {
    const ttl = await this.redis.client.ttl(sessKey(sid));
    return ttl > 0 ? ttl : null;
  }

  async destroy(sid: string): Promise<void> {
    const r = this.redis.client;
    const userId = await r.get(sessKey(sid));
    if (!userId) return;
    await r.multi().del(sessKey(sid)).srem(indexKey(userId), sid).exec();
    this.events.emit(AUTH_LOGOUT_EVENT, { userId, sid } satisfies AuthLogoutEvent);
  }

  async destroyAllFor(userId: string): Promise<void> {
    const sids = await this.redis.client.smembers(indexKey(userId));
    for (const sid of sids) await this.destroy(sid);
    await this.redis.client.del(indexKey(userId));
  }
}
