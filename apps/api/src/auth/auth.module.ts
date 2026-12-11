import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from '../common/guards/auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { DemoLoginService } from './demo-login.service';
import { IDENTITY_KEYS, RemoteIdentityKeys } from './identity-keys';
import { SessionService } from './session.service';

@Module({
  imports: [UsersModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    DemoLoginService,
    SessionService,
    { provide: IDENTITY_KEYS, useClass: RemoteIdentityKeys },
    // Thứ tự quan trọng: xác thực rồi mới kiểm tra vai trò.
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
  exports: [SessionService, AuthService],
})
export class AuthModule {}
