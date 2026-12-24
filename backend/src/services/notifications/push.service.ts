import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK, type Clock } from '../../config/clock';
import { ENV, type Env } from '../../config/env';
import { PrismaService } from '../../config/prisma.service';
import { subscribeSchema } from '../../models/push.model';
import { errorMessage, invalid, notFound } from '../../utils/errors';
import { isQuietNow } from '../../utils/quiet-hours';
import { parseInput } from '../../utils/validation';
import { UsersService } from '../users/users.service';

export interface PushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** Bộ gửi Web Push thật bọc `webpush.sendNotification`; kiểm thử thay bằng bản giả (không chạm mạng). */
export interface PushSender {
  send(subscription: PushTarget, payload: string, ttlSeconds: number): Promise<unknown>;
}
export const WEB_PUSH_SENDER = Symbol('WEB_PUSH_SENDER');

/** Máy nhận đang mất mạng thì dịch vụ đẩy giữ thông báo hộ chừng này. */
const DEFAULT_TTL_SECONDS = 24 * 60 * 60;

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

  async send(subscription: PushTarget, payload: string, ttlSeconds: number): Promise<unknown> {
    if (!this.configured) return null;
    return (await this.load()).sendNotification(subscription, payload, { TTL: ttlSeconds });
  }
}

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
    if (!this.env.VAPID_PUBLIC_KEY) throw notFound('Máy chủ chưa bật thông báo đẩy.');
    return this.env.VAPID_PUBLIC_KEY;
  }

  /** Một endpoint chỉ thuộc một người: đăng ký lại bằng tài khoản khác thì chuyển chủ. */
  async subscribe(userId: string, input: unknown): Promise<void> {
    const { endpoint, keys } = parseInput(subscribeSchema, input ?? {});
    await this.prisma.pushSubscription.upsert({
      where: { endpoint },
      create: { userId, endpoint, p256dh: keys.p256dh, auth: keys.auth },
      update: { userId, p256dh: keys.p256dh, auth: keys.auth },
    });
  }

  async unsubscribe(userId: string, endpoint: unknown): Promise<void> {
    if (typeof endpoint !== 'string' || !endpoint) throw invalid('Thiếu địa chỉ đăng ký thông báo.');
    await this.prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
  }

  /** Gửi tới mọi thiết bị của người dùng; endpoint trả 404/410 thì xóa. Trả về số thiết bị gửi được. Đang trong giờ yên lặng thì bỏ qua (0). */
  async send(userId: string, payload: object, ttlSeconds = DEFAULT_TTL_SECONDS): Promise<number> {
    const user = await this.users.findById(userId);
    if (user && isQuietNow(user, this.clock.now())) return 0;
    const subs = await this.prisma.pushSubscription.findMany({ where: { userId } });
    const body = JSON.stringify(payload);
    let sent = 0;
    for (const s of subs) {
      try {
        await this.sender.send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, ttlSeconds);
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number } | null)?.statusCode;
        if (status === 404 || status === 410) {
          await this.prisma.pushSubscription.deleteMany({ where: { id: s.id } });
        } else {
          this.logger.warn(`Gửi Web Push lỗi (${status ?? 'không rõ'}): ${errorMessage(e)}`);
        }
      }
    }
    return sent;
  }
}
