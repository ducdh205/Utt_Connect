import { DynamicModule, Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { ChatModule } from './chat/chat.module';
import { ClassesModule } from './classes/classes.module';
import { UsersModule } from './users/users.module';
import { CommonModule } from './common/common.module';
import { ENV, type Env } from './config/env';

@Module({})
export class AppModule {
  static register(env: Env): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: [EventEmitterModule.forRoot(), CommonModule, UsersModule, ClassesModule, ChatModule, AuthModule, AdminModule],
      providers: [{ provide: ENV, useValue: env }],
      exports: [ENV],
    };
  }
}
