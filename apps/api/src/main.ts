import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';
import { AppModule } from './app.module';
import { loadEnv, trustProxyOf, type Env } from './config/env';

/**
 * `trust proxy` chỉ gồm chặng Caddy (mạng Docker riêng PROXY_SUBNET, hoặc TRUST_PROXY): Caddy đặt X-Forwarded-For
 * đúng một IP là IP thật của người dùng (lấy từ tunnel). Kết nối thẳng tới cổng API thì X-Forwarded-For bị bỏ qua.
 */
export function configureApp(app: NestExpressApplication, env: Pick<Env, 'TRUST_PROXY' | 'PROXY_SUBNET'>) {
  app.setGlobalPrefix('api');
  app.set('trust proxy', trustProxyOf(env));
  app.use(cookieParser());
}

async function bootstrap() {
  loadDotenv({ path: resolve(__dirname, '../../../.env'), quiet: true });
  const env = loadEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(env));
  configureApp(app, env);
  await app.listen(env.API_PORT, '0.0.0.0');
}

if (require.main === module) {
  void bootstrap();
}
