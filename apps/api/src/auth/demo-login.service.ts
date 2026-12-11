import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import { isIPv6 } from 'node:net';
import { z } from 'zod';
import { AppError } from '../common/errors';
import { RedisService } from '../common/redis.service';
import { ENV, type Env } from '../config/env';
import type { User } from '../generated/prisma/client';
import { UsersService } from '../users/users.service';

export const DEMO_MAX_ATTEMPTS = 10;
export const DEMO_WINDOW_SECONDS = 900;

/** Giá trị mẫu trong .env.example: ai đọc README cũng biết, nên không được dùng khi mở link công khai. */
export const DEFAULT_DEMO_PASSCODE = 'demo-passcode';
export const DEFAULT_DEMO_STAFF_PASSCODE = 'demo-staff-passcode';
export const MIN_PUBLIC_PASSCODE_LENGTH = 8;

/**
 * Biến mã truy cập yếu khi APP_ORIGIN là https (link công khai qua tunnel): bằng giá trị mẫu hoặc ngắn hơn 8 ký tự.
 * Chạy http trên máy cục bộ thì không kiểm.
 */
export function weakDemoPasscodes(env: Pick<Env, 'APP_ORIGIN' | 'DEMO_PASSCODE' | 'DEMO_STAFF_PASSCODE'>): string[] {
  if (!env.APP_ORIGIN.startsWith('https')) return [];
  const weak = (v: string | undefined) =>
    v !== undefined && (v === DEFAULT_DEMO_PASSCODE || v === DEFAULT_DEMO_STAFF_PASSCODE || v.length < MIN_PUBLIC_PASSCODE_LENGTH);
  return (['DEMO_PASSCODE', 'DEMO_STAFF_PASSCODE'] as const).filter((k) => weak(env[k]));
}

/** Đổi một địa chỉ IPv6 sang 4 nhóm đầu (/64): một thiết bị thường có cả dải /64, đổi địa chỉ trong dải không né được giới hạn. */
function ipv6Prefix64(ip: string): string {
  const [head, tail = ''] = ip.split('::');
  const h = head ? head.split(':') : [];
  const t = ip.includes('::') ? (tail ? tail.split(':') : []) : [];
  const groups = ip.includes('::') ? [...h, ...Array(8 - h.length - t.length).fill('0'), ...t] : h;
  return `${groups
    .slice(0, 4)
    .map((g) => (parseInt(g, 16) || 0).toString(16))
    .join(':')}::/64`;
}

/** Khóa Redis đếm số lần thử sai theo IP thật của người dùng (req.ip sau khi Express tin chặng Caddy). */
export function demoAttemptKey(ip: string): string {
  let a = ip.trim().toLowerCase();
  if (a.startsWith('::ffff:') && a.includes('.')) a = a.slice('::ffff:'.length);
  if (isIPv6(a)) a = ipv6Prefix64(a.split('%')[0]);
  return 'demo:ip:' + a;
}

const bodySchema = z.object({
  email: z.string({ error: 'Hãy nhập email.' }).trim().min(1, 'Hãy nhập email.'),
  passcode: z.string({ error: 'Hãy nhập mã truy cập.' }).min(1, 'Hãy nhập mã truy cập.'),
});

const digest = (s: string) => createHash('sha256').update(s).digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

@Injectable()
export class DemoLoginService implements OnModuleInit {
  private readonly logger = new Logger('DemoLogin');

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly redis: RedisService,
    private readonly users: UsersService,
  ) {}

  onModuleInit() {
    const weak = this.env.DEMO_MODE ? weakDemoPasscodes(this.env) : [];
    if (weak.length === 0) return;
    const line = '!'.repeat(78);
    this.logger.warn(
      [
        line,
        `ĐĂNG NHẬP DEMO BỊ KHÓA: APP_ORIGIN là https (${this.env.APP_ORIGIN}) nhưng ${weak.join(' và ')} vẫn là giá trị mẫu`,
        `hoặc ngắn hơn ${MIN_PUBLIC_PASSCODE_LENGTH} ký tự. Đặt mã riêng trong .env rồi khởi động lại API.`,
        line,
      ].join('\n'),
    );
  }

  /** Đăng nhập thử: cần DEMO_MODE, tối đa 10 lần sai mỗi IP trong 15 phút, mã staff riêng cho ADMIN/MODERATOR. */
  async login(ip: string, body: unknown): Promise<User> {
    if (!this.env.DEMO_MODE) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy nội dung yêu cầu.');
    if (weakDemoPasscodes(this.env).length > 0) {
      throw new AppError(
        503,
        'SERVICE_UNAVAILABLE',
        'Đăng nhập thử đang tạm khóa vì mã truy cập của bản dùng thử chưa được đổi khỏi giá trị mặc định. Hãy báo người tổ chức buổi dùng thử.',
      );
    }

    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) throw new AppError(422, 'VALIDATION', parsed.error.issues[0].message);
    const { email, passcode } = parsed.data;

    // Giữ chỗ nguyên tử trước khi kiểm tra mã: các request song song không thể cùng lọt qua.
    // Đăng nhập đúng thì trả chỗ (DECR), nên chỉ lần sai mới bị tính. Email không tồn tại cũng bị tính như mã sai
    // (cùng thông báo, cùng bộ đếm) để không lộ tài khoản nào có thật; bộ đếm theo IP thật nên gõ nhầm chỉ ảnh hưởng chính máy đó.
    const key = demoAttemptKey(ip);
    const slot = await this.redis.client.incr(key);
    if (slot === 1) await this.redis.client.expire(key, DEMO_WINDOW_SECONDS);
    if (slot > DEMO_MAX_ATTEMPTS) {
      throw new AppError(429, 'RATE_LIMITED', 'Bạn đã thử sai quá nhiều lần. Hãy đợi 15 phút rồi thử lại.');
    }

    const user = await this.users.findByEmail(email);
    const staff = user?.role === 'ADMIN' || user?.role === 'MODERATOR';
    const expected = staff ? this.env.DEMO_STAFF_PASSCODE : this.env.DEMO_PASSCODE;
    if (!user || !expected || !same(passcode, expected)) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Email hoặc mã truy cập không đúng.');
    }
    await this.redis.client.decr(key);
    return user;
  }
}
