import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { PrismaClient } from '../src/generated/prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { CLOCK, type Clock } from '../src/common/clock';
import { PrismaService } from '../src/common/prisma.service';
import { loadEnv } from '../src/config/env';
import { configureApp } from '../src/main';

export class FakeClock implements Clock {
  constructor(private current = new Date('2026-12-08T03:00:00Z')) {}
  now(): Date {
    return new Date(this.current);
  }
  set(d: Date | string) {
    this.current = new Date(d);
  }
  advance(ms: number) {
    this.current = new Date(this.current.getTime() + ms);
  }
}

export interface Ctx {
  app: NestExpressApplication;
  prisma: PrismaService;
  http(): ReturnType<typeof request.agent>;
  clock: FakeClock;
  close(): Promise<void>;
}

/** Khởi động app với env đọc từ process.env (.env.test), cho phép ghi đè từng biến. */
export async function bootApp(overrides: Record<string, string> = {}): Promise<Ctx> {
  const env = loadEnv({ ...process.env, ...overrides });
  const clock = new FakeClock();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.register(env)] })
    .overrideProvider(CLOCK)
    .useValue(clock)
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  return {
    app,
    prisma: app.get(PrismaService),
    http: () => request.agent(app.getHttpServer()),
    clock,
    close: () => app.close(),
  };
}

/** TRUNCATE mọi bảng (trừ bảng migrate). */
export async function resetDb(prisma: PrismaClient): Promise<void> {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (rows.length === 0) return;
  const list = rows.map((r) => `"public"."${r.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
}
