import { Inject, Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import type { NotificationPayload } from '@utt/shared';
import type { Job, Worker } from 'bullmq';
import { CLOCK, type Clock } from '../../config/clock';
import { ENV, type Env } from '../../config/env';
import { PrismaService } from '../../config/prisma.service';
import { NOTIFICATIONS_QUEUE_NAME, startWorker, workersEnabled } from '../../config/queues';
import { isQuietNow } from '../../utils/quiet-hours';
import { SafetyService } from '../moderation/safety.service';
import { UsersService } from '../users/users.service';
import { MESSAGE_PUSH_JOB, type MessagePushJobData, MessagePushService } from './message-push.service';
import { GROUP_POST, NotificationsService, PUSH_JOB, type PushJobData } from './notifications.service';
import { NotifySettingsService } from './notify-settings.service';
import { PushService } from './push.service';

/** Xử lý hàng đợi `notifications`. Điều kiện nào cũng hỏi lại lúc chạy, vì job có thể đã chờ nhiều giờ. */
@Injectable()
export class PushProcessor implements OnApplicationBootstrap, OnModuleDestroy {
  private worker: Worker | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly messagePush: MessagePushService,
    private readonly push: PushService,
    private readonly settings: NotifySettingsService,
    private readonly users: UsersService,
    private readonly safety: SafetyService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onApplicationBootstrap() {
    if (workersEnabled(this.env))
      this.worker = startWorker(NOTIFICATIONS_QUEUE_NAME, this.env, (job) => this.process(job));
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }

  async process(job: Pick<Job, 'name' | 'data'>): Promise<void> {
    if (job.name === MESSAGE_PUSH_JOB) return this.messagePush.push(job.data as MessagePushJobData);
    if (job.name !== PUSH_JOB) return;
    const { userId, notificationId } = job.data as PushJobData;
    const n = await this.prisma.notification.findUnique({ where: { id: notificationId } });
    if (!n || n.readAt || n.pushedAt) return;
    const payload = n.payload as unknown as NotificationPayload;
    // Người nhận có thể vừa hạ mức của loại này hoặc của nhóm trong lúc job chờ.
    const levels = await this.settings.levelsFor([userId], n.type, payload.groupId as string | undefined);
    if (levels.get(userId) !== 'PUSH') return;
    if (payload.actorId && (await this.safety.isBlocked(userId, payload.actorId as string))) return;

    const now = this.clock.now();
    const expiresAt = payload.expiresAt ? new Date(payload.expiresAt as string) : undefined;
    if (expiresAt && expiresAt <= now) return;
    // Hạn nộp đã bị xóa hoặc dời sang lúc khác thì lời nhắc này không còn đúng.
    if (payload.deadlineId) {
      const where = { id: payload.deadlineId as string, dueAt: expiresAt };
      if ((await this.prisma.deadline.count({ where })) === 0) return;
    }
    // Vừa đặt hoặc kéo dài giờ yên lặng: xếp hàng lại, việc nào không chờ được thì bỏ.
    const user = await this.users.findById(userId);
    if (user && isQuietNow(user, now)) return this.notifications.queuePush([n]);

    const sent = await this.push.send(
      userId,
      { title: payload.title, body: payload.body, url: payload.url, type: n.type, notificationId: n.id },
      expiresAt && Math.floor((expiresAt.getTime() - now.getTime()) / 1000),
    );
    if (sent > 0 && n.type === GROUP_POST)
      await this.prisma.notification.updateMany({ where: { id: n.id }, data: { pushedAt: now } });
  }
}
