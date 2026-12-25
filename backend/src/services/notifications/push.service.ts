import { Inject, Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { CLOCK, type Clock } from '../../config/clock';
import { ENV, type Env } from '../../config/env';
import { PrismaService } from '../../config/prisma.service';
import type { PushSubscription } from '../../generated/prisma/client';
import { subscribeSchema } from '../../models/push.model';
import { errorMessage, invalid, notFound } from '../../utils/errors';
import { isQuietNow } from '../../utils/quiet-hours';
import { parseInput } from '../../utils/validation';
import { AUTH_LOGOUT_EVENT, type AuthLogoutEvent, deviceIdOf, SessionService } from '../auth/session.service';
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

/** Lời cuối. Tới được cả máy vẫn đang đăng nhập (phiên cũ của máy đó bị đăng xuất từ xa) nên không nói "đăng nhập lại". */
const LAST_WORD = {
  title: 'UTT Connect',
  body: 'Mở UTT Connect để tiếp tục nhận thông báo.',
  url: '/login',
};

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
    private readonly sessions: SessionService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  vapidPublicKey(): string {
    if (!this.env.VAPID_PUBLIC_KEY) throw notFound('Máy chủ chưa bật thông báo đẩy.');
    return this.env.VAPID_PUBLIC_KEY;
  }

  /** Một endpoint chỉ thuộc một người: đăng ký lại bằng tài khoản khác thì chuyển chủ. */
  async subscribe(userId: string, deviceId: string, input: unknown): Promise<void> {
    const { endpoint, keys } = parseInput(subscribeSchema, input ?? {});
    await this.prisma.pushSubscription.upsert({
      where: { endpoint },
      create: { userId, deviceId, endpoint, p256dh: keys.p256dh, auth: keys.auth },
      update: { userId, deviceId, p256dh: keys.p256dh, auth: keys.auth, endedAt: null, legacyUntil: null },
    });
  }

  /**
   * Đăng ký này của đúng người đang đăng nhập thì gắn vào phiên hiện tại và trả true. Của người khác thì ngưng: trình duyệt
   * đó nay do người này dùng, không được hiện thông báo của người trước. Người trước quay lại thì chính hàm này nối tiếp.
   */
  async resume(userId: string, deviceId: string, input: unknown): Promise<boolean> {
    const endpoint = this.endpointOf(input);
    const { count } = await this.prisma.pushSubscription.updateMany({
      where: { userId, endpoint },
      data: { deviceId, endedAt: null, legacyUntil: null },
    });
    if (count > 0) return true;
    await this.prisma.pushSubscription.updateMany({
      where: { endpoint, userId: { not: userId }, endedAt: null },
      data: { endedAt: new Date() },
    });
    return false;
  }

  async unsubscribe(userId: string, endpoint: unknown): Promise<void> {
    await this.prisma.pushSubscription.deleteMany({ where: { userId, endpoint: this.endpointOf(endpoint) } });
  }

  private endpointOf(value: unknown): string {
    if (typeof value !== 'string' || !value) throw invalid('Thiếu địa chỉ đăng ký thông báo.');
    return value;
  }

  async removeAll(userId: string): Promise<void> {
    await this.prisma.pushSubscription.deleteMany({ where: { userId } });
  }

  /** Coi mọi đăng ký chưa gắn với phiên nào là đã hết hạn; máy nào mở lại ứng dụng thì nhận tiếp. */
  async endUnbound(userId: string): Promise<void> {
    await this.prisma.pushSubscription.updateMany({
      where: { userId, deviceId: null },
      data: { legacyUntil: new Date() },
    });
  }

  /** Máy đã đăng xuất thì bỏ hẳn đăng ký; chính người đó đăng nhập đè thì giữ lại để `resume` nối tiếp. */
  @OnEvent(AUTH_LOGOUT_EVENT)
  async onLogout({ userId, sid, replaced }: AuthLogoutEvent): Promise<void> {
    const where = { userId, deviceId: deviceIdOf(sid) };
    if (replaced) await this.prisma.pushSubscription.updateMany({ where, data: { endedAt: new Date() } });
    else await this.prisma.pushSubscription.deleteMany({ where });
  }

  /**
   * Gửi tới mọi máy còn đăng nhập của người dùng, trả về số máy gửi được. Đang trong giờ yên lặng thì bỏ qua (0). Máy đã hết
   * phiên chỉ nhận một lời cuối, không kèm nội dung và không được tính.
   */
  async send(userId: string, payload: object, ttlSeconds = DEFAULT_TTL_SECONDS): Promise<number> {
    const user = await this.users.findById(userId);
    if (user && isQuietNow(user, this.clock.now())) return 0;
    const subs = await this.prisma.pushSubscription.findMany({ where: { userId, endedAt: null } });
    if (subs.length === 0) return 0;
    const live = new Set((await this.sessions.list(userId)).map((s) => s.id));
    // Hạn của đăng ký cũ theo giờ thật như hạn phiên, không theo đồng hồ demo.
    const active = (s: PushSubscription) =>
      s.deviceId ? live.has(s.deviceId) : !s.legacyUntil || s.legacyUntil > new Date();
    let sent = 0;
    for (const s of subs) {
      if (active(s)) sent += Number(await this.deliver(s, payload, ttlSeconds));
      else if (await this.end(s)) await this.deliver(s, LAST_WORD, DEFAULT_TTL_SECONDS);
    }
    return sent;
  }

  /** Đánh dấu đã ngưng; chỉ một nơi gọi nhận được true, và máy vừa được nối vào phiên khác thì không ai nhận. */
  private async end({ id, deviceId }: PushSubscription): Promise<boolean> {
    const where = { id, deviceId, endedAt: null };
    return (await this.prisma.pushSubscription.updateMany({ where, data: { endedAt: new Date() } })).count > 0;
  }

  /** Địa chỉ trả 404/410 thì xóa đăng ký. */
  private async deliver(s: PushSubscription, payload: object, ttlSeconds: number): Promise<boolean> {
    try {
      const target = { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } };
      await this.sender.send(target, JSON.stringify(payload), ttlSeconds);
      return true;
    } catch (e) {
      const status = (e as { statusCode?: number } | null)?.statusCode;
      if (status === 404 || status === 410) await this.prisma.pushSubscription.deleteMany({ where: { id: s.id } });
      else this.logger.warn(`Gửi Web Push lỗi (${status ?? 'không rõ'}): ${errorMessage(e)}`);
      return false;
    }
  }
}
