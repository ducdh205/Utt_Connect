import { Inject, Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { Queue, type Job, type Worker } from 'bullmq';
import { CLOCK, type Clock } from '../common/clock';
import { ENV, type Env } from '../config/env';
import { LIFECYCLE_QUEUE, LIFECYCLE_QUEUE_NAME, startWorker, workersEnabled } from '../jobs/jobs.module';
import { DeadlinesService } from './deadlines.service';
import { LifecycleService } from './lifecycle.service';

export const ARCHIVE_DUE_JOB = 'archive-due';
export const END_REMINDER_JOB = 'end-reminder';
export const ARCHIVE_EVERY_MS = 3_600_000;
export const REMINDER_EVERY_MS = 86_400_000;
export const DUE_REMINDER_JOB = 'due-reminders';
export const DUE_REMINDER_EVERY_MS = 15 * 60_000;

/** Hàng đợi `lifecycle`: lưu trữ lớp mỗi giờ, nhắc học kỳ sắp hết mỗi ngày, nhắc hạn nộp mỗi 15 phút. Không chạy khi NODE_ENV=test. */
@Injectable()
export class LifecycleProcessor implements OnApplicationBootstrap, OnModuleDestroy {
  private worker: Worker | null = null;

  constructor(
    private readonly lifecycle: LifecycleService,
    private readonly deadlines: DeadlinesService,
    @Inject(LIFECYCLE_QUEUE) private readonly queue: Queue,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async onApplicationBootstrap() {
    if (!workersEnabled(this.env)) return;
    this.worker = startWorker(LIFECYCLE_QUEUE_NAME, this.env, (job) => this.process(job));
    await this.queue.upsertJobScheduler(ARCHIVE_DUE_JOB, { every: ARCHIVE_EVERY_MS }, { name: ARCHIVE_DUE_JOB });
    await this.queue.upsertJobScheduler(END_REMINDER_JOB, { every: REMINDER_EVERY_MS }, { name: END_REMINDER_JOB });
    await this.queue.upsertJobScheduler(DUE_REMINDER_JOB, { every: DUE_REMINDER_EVERY_MS }, { name: DUE_REMINDER_JOB });
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }

  async process(job: Pick<Job, 'name'>): Promise<number | void> {
    if (job.name === ARCHIVE_DUE_JOB) return this.lifecycle.archiveDueSections(this.clock.now());
    if (job.name === END_REMINDER_JOB) return this.lifecycle.remindEndingSections(this.clock.now());
    if (job.name === DUE_REMINDER_JOB) return this.deadlines.sendDueReminders(this.clock.now());
  }
}
