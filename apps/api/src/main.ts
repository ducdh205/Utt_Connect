import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';
import { AppModule } from './app.module';
import { loadEnv } from './config/env';

export function configureApp(app: NestExpressApplication) {
  app.setGlobalPrefix('api');
  app.set('trust proxy', 1);
  app.use(cookieParser());
}

async function bootstrap() {
  loadDotenv({ path: resolve(__dirname, '../../../.env'), quiet: true });
  const env = loadEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(env));
  configureApp(app);
  await app.listen(env.API_PORT, '0.0.0.0');
}

if (require.main === module) {
  void bootstrap();
}
