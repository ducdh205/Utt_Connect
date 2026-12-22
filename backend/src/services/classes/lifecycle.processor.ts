import { Inject, Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { Queue, type Job, type Worker } from 'bullmq';
import { CLOCK, type Clock } from '../../config/clock';
import { ENV, type Env } from '../../config/env';
import { LIFECYCLE_QUEUE, LIFECYCLE_QUEUE_NAME, startWorker, workersEnabled } from '../../config/queues';
import { DAY_MS, HOUR_MS } from '../../utils/time';
import { DeadlinesService } from './deadlines.service';
import { LifecycleService } from './lifecycle.service';

const ARCHIVE_DUE_JOB = 'archive-due';
const END_REMINDER_JOB = 'end-reminder';
const DUE_REMINDER_JOB = 'due-reminders';

const SCHEDULE = [
  { name: ARCHIVE_DUE_JOB, every: HOUR_MS },
  { name: END_REMINDER_JOB, every: DAY_MS },
  { name: DUE_REMINDER_JOB, every: 15 * 60_000 },
];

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
    for (const { name, every } of SCHEDULE) await this.queue.upsertJobScheduler(name, { every }, { name });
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
