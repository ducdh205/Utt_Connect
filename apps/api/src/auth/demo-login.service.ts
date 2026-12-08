import { Inject, Injectable } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../common/errors';
import { RedisService } from '../common/redis.service';
import { ENV, type Env } from '../config/env';
import type { User } from '../generated/prisma/client';
import { UsersService } from '../users/users.service';

export const DEMO_MAX_ATTEMPTS = 10;
export const DEMO_WINDOW_SECONDS = 900;

const bodySchema = z.object({
  email: z.string({ error: 'Hãy nhập email.' }).trim().min(1, 'Hãy nhập email.'),
  passcode: z.string({ error: 'Hãy nhập mã truy cập.' }).min(1, 'Hãy nhập mã truy cập.'),
});

const digest = (s: string) => createHash('sha256').update(s).digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

@Injectable()
export class DemoLoginService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly redis: RedisService,
    private readonly users: UsersService,
  ) {}

  /** Đăng nhập thử: cần DEMO_MODE, tối đa 10 lần sai mỗi IP trong 15 phút, mã staff riêng cho ADMIN/MODERATOR. */
  async login(ip: string, body: unknown): Promise<User> {
    if (!this.env.DEMO_MODE) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy nội dung yêu cầu.');

    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) throw new AppError(422, 'VALIDATION', parsed.error.issues[0].message);
    const { email, passcode } = parsed.data;

    // Giữ chỗ nguyên tử trước khi kiểm tra mã: các request song song không thể cùng lọt qua.
    // Đăng nhập đúng thì trả chỗ (DECR), nên chỉ lần sai mới bị tính.
    const key = 'demo:ip:' + ip;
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
