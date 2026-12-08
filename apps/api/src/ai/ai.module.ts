import { Module, type OnModuleDestroy, Inject } from '@nestjs/common';
import { Queue } from 'bullmq';
import { ENV, type Env } from '../config/env';
import { DocumentsModule } from '../documents/documents.module';
import { bullConnection } from '../jobs/jobs.module';
import { UsersModule } from '../users/users.module';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { AI_INGEST_QUEUE } from './ai.tokens';
import { AI_PROVIDER, type AiProvider } from './ai-provider';
import { FakeAiProvider } from './fake-ai.provider';
import { AI_INGEST_QUEUE_NAME, IngestProcessor } from './ingest.processor';

export { AI_INGEST_QUEUE } from './ai.tokens';

/** Chọn nhà cung cấp theo AI_PROVIDER. Hiện chỉ có `fake` (không gọi mạng, không tốn phí). */
export function createAiProvider(env: Pick<Env, 'AI_PROVIDER'>): AiProvider {
  if (env.AI_PROVIDER === 'fake') return new FakeAiProvider();
  throw new Error(`AI_PROVIDER="${env.AI_PROVIDER}" chưa được hỗ trợ (chỉ có "fake").`);
}

/** Trợ lý AI theo môn. ClassesService, PrismaService, RedisService, StorageService là toàn cục. */
@Module({
  imports: [UsersModule, DocumentsModule],
  controllers: [AiController],
  providers: [
    { provide: AI_PROVIDER, inject: [ENV], useFactory: createAiProvider },
    {
      provide: AI_INGEST_QUEUE,
      inject: [ENV],
      useFactory: (env: Env) => {
        const q = new Queue(AI_INGEST_QUEUE_NAME, { connection: bullConnection(env) });
        q.on('error', () => undefined);
        return q;
      },
    },
    AiService,
    IngestProcessor,
  ],
  exports: [AiService],
})
export class AiModule implements OnModuleDestroy {
  constructor(@Inject(AI_INGEST_QUEUE) private readonly queue: Queue) {}

  async onModuleDestroy() {
    await this.queue.close();
  }
}
