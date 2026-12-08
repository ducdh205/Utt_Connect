import { DynamicModule, Module } from '@nestjs/common';
import { CommonModule } from './common/common.module';
import { ENV, type Env } from './config/env';

@Module({})
export class AppModule {
  static register(env: Env): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: [CommonModule],
      providers: [{ provide: ENV, useValue: env }],
      exports: [ENV],
    };
  }
}
