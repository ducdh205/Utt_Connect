import { Inject, Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import type { Job, Worker } from 'bullmq';
import { ENV, type Env } from '../../config/env';
import { NOTIFICATIONS_QUEUE_NAME, startWorker, workersEnabled } from '../../config/queues';
import { NotificationsService, PUSH_JOB, type PushJobData } from './notifications.service';
import { NotifySettingsService } from './notify-settings.service';
import { PushService } from './push.service';

/** Xử lý hàng đợi `notifications`. Giờ yên lặng do NotificationsService.notify (không đưa job vào) và PushService.send (job đã chờ sẵn) chặn. */
@Injectable()
export class PushProcessor implements OnApplicationBootstrap, OnModuleDestroy {
  private worker: Worker | null = null;

  constructor(
    private readonly notifications: NotificationsService,
    private readonly push: PushService,
    private readonly settings: NotifySettingsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onApplicationBootstrap() {
    if (workersEnabled(this.env))
      this.worker = startWorker(NOTIFICATIONS_QUEUE_NAME, this.env, (job) => this.process(job as Job<PushJobData>));
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }

  async process(job: Pick<Job<PushJobData>, 'name' | 'data'>): Promise<void> {
    if (job.name !== PUSH_JOB) return;
    const n = await this.notifications.getById(job.data.notificationId);
    if (!n || n.readAt) return;
    // Người nhận có thể vừa hạ mức của loại này hoặc của nhóm trong lúc job chờ.
    const levels = await this.settings.levelsFor([job.data.userId], n.type, n.payload.groupId as string | undefined);
    if (levels.get(job.data.userId) !== 'PUSH') return;
    await this.push.send(job.data.userId, {
      title: n.payload.title,
      body: n.payload.body,
      url: n.payload.url,
      type: n.type,
      notificationId: n.id,
    });
  }
}
