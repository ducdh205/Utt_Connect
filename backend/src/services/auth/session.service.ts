import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { createHash, randomBytes } from 'node:crypto';
import { RedisService } from '../../config/redis.service';
import type { Role, UserStatus } from '../../generated/prisma/client';
import { deviceName, UNKNOWN_DEVICE } from '../../utils/device-name';
import { UsersService } from '../users/users.service';

export interface SessionUser {
  id: string;
  role: Role;
  status: UserStatus;
  sid: string;
}

/** Một phiên còn sống. `sid` chỉ dùng trong máy chủ; ra ngoài thì dùng `id`. */
export interface Session {
  sid: string;
  id: string;
  name: string;
  /** null: phiên có từ trước khi ghi thông tin máy. */
  createdAt: Date | null;
  lastSeenAt: Date | null;
}

export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
/** Lần dùng gần nhất ghi thưa chừng này, để không phải ghi ở mỗi yêu cầu. */
const TOUCH_EVERY_MS = 10 * 60_000;

export const AUTH_LOGOUT_EVENT = 'auth.logout';
export interface AuthLogoutEvent {
  userId: string;
  sid: string;
  /** Chính người đó vừa đăng nhập lại trên cùng trình duyệt. */
  replaced?: true;
}

const sessKey = (sid: string) => `sess:${sid}`;
const metaKey = (sid: string) => `sessmeta:${sid}`;
const indexKey = (userId: string) => `usess:${userId}`;

/** Mã máy đưa ra ngoài được: không suy ngược ra mã phiên. */
export const deviceIdOf = (sid: string) => createHash('sha256').update(sid).digest('base64url').slice(0, 22);

/** Kiểm và ghi trong một lệnh, nên phiên vừa bị hủy không thể được tạo lại. */
const TOUCH = `
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
local seen = redis.call('HGET', KEYS[2], 'lastSeenAt')
if seen and ARGV[4] - seen < tonumber(ARGV[5]) then return 0 end
redis.call('HSET', KEYS[2], 'device', ARGV[3], 'lastSeenAt', ARGV[4])
redis.call('SADD', KEYS[3], ARGV[2])
for _, key in ipairs(KEYS) do redis.call('EXPIRE', key, ARGV[6]) end
return 1`;

/**
 * Phiên lưu trong Redis: `sess:<sid>` → userId, `sessmeta:<sid>` → tên máy và lúc dùng, `usess:<userId>` → các phiên của
 * một người. Vai trò và trạng thái đọc lại từ DB để thay đổi có hiệu lực ngay. Hạn phiên theo giờ thật, không theo đồng hồ demo.
 */
@Injectable()
export class SessionService {
  constructor(
    private readonly redis: RedisService,
    private readonly users: UsersService,
    private readonly events: EventEmitter2,
  ) {}

  async create(userId: string, userAgent?: string): Promise<string> {
    const sid = randomBytes(32).toString('base64url');
    const now = Date.now();
    const r = this.redis.client;
    await r
      .multi()
      .set(sessKey(sid), userId, 'EX', SESSION_TTL_SECONDS)
      .hset(metaKey(sid), { device: deviceName(userAgent), createdAt: now, lastSeenAt: now })
      .expire(metaKey(sid), SESSION_TTL_SECONDS)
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

  /** Quá 10 phút từ lần dùng trước thì ghi lại và cho phiên đủ 30 ngày từ đầu, trả true để đặt lại cookie. */
  async touch({ id, sid }: Pick<SessionUser, 'id' | 'sid'>, userAgent?: string): Promise<boolean> {
    const keys = [sessKey(sid), metaKey(sid), indexKey(id)];
    const args = [id, sid, deviceName(userAgent), Date.now(), TOUCH_EVERY_MS, SESSION_TTL_SECONDS];
    return (await this.redis.client.eval(TOUCH, keys.length, ...keys, ...args)) === 1;
  }

  /** Mọi phiên còn sống của một người; phiên đã hết hạn còn sót trong danh sách thì dọn luôn. */
  async list(userId: string): Promise<Session[]> {
    const r = this.redis.client;
    const sids = await r.smembers(indexKey(userId));
    const live: Session[] = [];
    const gone: string[] = [];
    await Promise.all(
      sids.map(async (sid) => {
        const [owner, meta] = await Promise.all([r.get(sessKey(sid)), r.hgetall(metaKey(sid))]);
        if (owner !== userId) return gone.push(sid);
        const at = (ms?: string) => (ms ? new Date(Number(ms)) : null);
        return live.push({
          sid,
          id: deviceIdOf(sid),
          name: meta.device ?? UNKNOWN_DEVICE,
          createdAt: at(meta.createdAt),
          lastSeenAt: at(meta.lastSeenAt),
        });
      }),
    );
    if (gone.length > 0) await r.srem(indexKey(userId), ...gone);
    return live;
  }

  /** Số giây còn lại của phiên (để socket tự ngắt đúng lúc hết hạn); null nếu không còn phiên. */
  async ttlSeconds(sid: string): Promise<number | null> {
    const ttl = await this.redis.client.ttl(sessKey(sid));
    return ttl > 0 ? ttl : null;
  }

  /** `replacedBy`: người vừa đăng nhập đè lên phiên này trên cùng trình duyệt. Xong thì thông báo đẩy của máy đó cũng đã dừng. */
  async destroy(sid: string, replacedBy?: string): Promise<void> {
    const r = this.redis.client;
    const userId = await r.get(sessKey(sid));
    if (!userId) return;
    await r.multi().del(sessKey(sid), metaKey(sid)).srem(indexKey(userId), sid).exec();
    await this.events.emitAsync(AUTH_LOGOUT_EVENT, {
      userId,
      sid,
      ...(replacedBy === userId && { replaced: true }),
    } satisfies AuthLogoutEvent);
  }

  async destroyAllFor(userId: string): Promise<void> {
    const sids = await this.redis.client.smembers(indexKey(userId));
    for (const sid of sids) await this.destroy(sid);
    await this.redis.client.del(indexKey(userId));
  }
}
