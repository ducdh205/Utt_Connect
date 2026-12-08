import { Inject, Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { Queue, type Job, type Worker } from 'bullmq';
import { CLOCK, type Clock } from '../common/clock';
import { ENV, type Env } from '../config/env';
import { LIFECYCLE_QUEUE, LIFECYCLE_QUEUE_NAME, startWorker, workersEnabled } from '../jobs/jobs.module';
import { LifecycleService } from './lifecycle.service';

export const ARCHIVE_DUE_JOB = 'archive-due';
export const END_REMINDER_JOB = 'end-reminder';
export const ARCHIVE_EVERY_MS = 3_600_000;
export const REMINDER_EVERY_MS = 86_400_000;

/** Hàng đợi `lifecycle`: lưu trữ lớp mỗi giờ, nhắc học kỳ sắp hết mỗi ngày. Không chạy khi NODE_ENV=test. */
@Injectable()
export class LifecycleProcessor implements OnApplicationBootstrap, OnModuleDestroy {
  private worker: Worker | null = null;

  constructor(
    private readonly lifecycle: LifecycleService,
    @Inject(LIFECYCLE_QUEUE) private readonly queue: Queue,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async onApplicationBootstrap() {
    if (!workersEnabled(this.env)) return;
    this.worker = startWorker(LIFECYCLE_QUEUE_NAME, this.env, (job) => this.process(job));
    await this.queue.upsertJobScheduler(ARCHIVE_DUE_JOB, { every: ARCHIVE_EVERY_MS }, { name: ARCHIVE_DUE_JOB });
    await this.queue.upsertJobScheduler(END_REMINDER_JOB, { every: REMINDER_EVERY_MS }, { name: END_REMINDER_JOB });
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }

  async process(job: Pick<Job, 'name'>): Promise<number | void> {
    if (job.name === ARCHIVE_DUE_JOB) return this.lifecycle.archiveDueSections(this.clock.now());
    if (job.name === END_REMINDER_JOB) return this.lifecycle.remindEndingSections(this.clock.now());
  }
}
