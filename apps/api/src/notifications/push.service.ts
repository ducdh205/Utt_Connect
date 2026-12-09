import { Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { CLOCK, type Clock } from '../common/clock';
import { AppError } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { ENV, type Env } from '../config/env';
import { UsersService } from '../users/users.service';
import { isQuietNow } from './quiet-hours';

export interface PushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** Bộ gửi Web Push thật bọc `webpush.sendNotification`; kiểm thử thay bằng bản giả (không chạm mạng). */
export interface PushSender {
  send(subscription: PushTarget, payload: string): Promise<unknown>;
}
export const WEB_PUSH_SENDER = Symbol('WEB_PUSH_SENDER');

@Injectable()
export class WebPushSender implements PushSender {
  private readonly logger = new Logger(WebPushSender.name);
  private readonly configured: boolean;
  private lib: Promise<typeof import('web-push')> | null = null;

  constructor(@Inject(ENV) private readonly env: Env) {
    this.configured = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT);
    if (!this.configured) this.logger.warn('Chưa cấu hình VAPID_*: Web Push bị tắt.');
  }

  /** web-push là gói ESM: nạp lười lúc gửi lần đầu (kiểm thử dùng bộ gửi giả nên không bao giờ nạp). */
  private load() {
    this.lib ??= import('web-push').then((m) => {
      m.setVapidDetails(this.env.VAPID_SUBJECT!, this.env.VAPID_PUBLIC_KEY!, this.env.VAPID_PRIVATE_KEY!);
      return m;
    });
    return this.lib;
  }

  async send(subscription: PushTarget, payload: string): Promise<unknown> {
    if (!this.configured) return null;
    return (await this.load()).sendNotification(subscription, payload, { TTL: 60 * 60 });
  }
}

/** Máy chủ đẩy của các trình duyệt (Chrome/Edge qua FCM, Firefox, Windows, Safari). Tên đúng bằng hoặc là tên miền con của mục bắt đầu bằng dấu chấm. */
const PUSH_HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'];
const PUSH_HOST_SUFFIXES = ['.notify.windows.com', '.push.apple.com'];

/** Chỉ nhận endpoint https tới dịch vụ đẩy đã biết: máy chủ không bao giờ POST tới địa chỉ tùy ý (SSRF vào mạng nội bộ). */
export function isKnownPushEndpoint(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return false;
  const host = u.hostname.toLowerCase();
  return PUSH_HOSTS.includes(host) || PUSH_HOST_SUFFIXES.some((s) => host.endsWith(s));
}

const subscribeSchema = z.object({
  endpoint: z
    .string({ error: 'Thiếu địa chỉ đăng ký thông báo.' })
    .url('Địa chỉ đăng ký thông báo không hợp lệ.')
    .max(2000)
    .refine(isKnownPushEndpoint, 'Địa chỉ đăng ký thông báo phải là https tới dịch vụ thông báo của trình duyệt.'),
  keys: z.object(
    {
      p256dh: z.string().min(1, 'Thiếu khóa đăng ký thông báo.'),
      auth: z.string().min(1, 'Thiếu khóa đăng ký thông báo.'),
    },
    { error: 'Thiếu khóa đăng ký thông báo.' },
  ),
});

@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(WEB_PUSH_SENDER) private readonly sender: PushSender,
    @Inject(ENV) private readonly env: Env,
    private readonly users: UsersService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  vapidPublicKey(): string {
    if (!this.env.VAPID_PUBLIC_KEY) throw new AppError(404, 'NOT_FOUND', 'Máy chủ chưa bật thông báo đẩy.');
    return this.env.VAPID_PUBLIC_KEY;
  }

  /** Một endpoint chỉ thuộc một người: đăng ký lại bằng tài khoản khác thì chuyển chủ. */
  async subscribe(userId: string, input: unknown): Promise<void> {
    const parsed = subscribeSchema.safeParse(input ?? {});
    if (!parsed.success) throw new AppError(422, 'VALIDATION', parsed.error.issues[0].message);
    const { endpoint, keys } = parsed.data;
    await this.prisma.pushSubscription.upsert({
      where: { endpoint },
      create: { userId, endpoint, p256dh: keys.p256dh, auth: keys.auth },
      update: { userId, p256dh: keys.p256dh, auth: keys.auth },
    });
  }

  async unsubscribe(userId: string, endpoint: unknown): Promise<void> {
    if (typeof endpoint !== 'string' || !endpoint) throw new AppError(422, 'VALIDATION', 'Thiếu địa chỉ đăng ký thông báo.');
    await this.prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
  }

  /** Gửi tới mọi thiết bị của người dùng; endpoint trả 404/410 thì xóa. Trả về số thiết bị gửi được. Đang trong giờ yên lặng thì bỏ qua (0). */
  async send(userId: string, payload: object): Promise<number> {
    const user = await this.users.findById(userId);
    if (user && isQuietNow(user, this.clock.now())) return 0;
    const subs = await this.prisma.pushSubscription.findMany({ where: { userId } });
    const body = JSON.stringify(payload);
    let sent = 0;
    for (const s of subs) {
      try {
        await this.sender.send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body);
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number } | null)?.statusCode;
        if (status === 404 || status === 410) {
          await this.prisma.pushSubscription.deleteMany({ where: { id: s.id } });
        } else {
          this.logger.warn(`Gửi Web Push lỗi (${status ?? 'không rõ'}): ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    }
    return sent;
  }
}
