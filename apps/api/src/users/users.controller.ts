import { Body, Controller, Get, HttpCode, Param, Patch } from '@nestjs/common';
import { AllowPending } from '../common/decorators/allow-pending';
import { CurrentUser } from '../common/decorators/current-user';
import type { SessionUser } from '../auth/session.service';
import type { User } from '../generated/prisma/client';
import { UsersService, type UserSettingsInput } from './users.service';

export function toMe(u: User) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    status: u.status,
    studentCode: u.studentCode,
    departmentId: u.departmentId,
    messagePolicy: u.messagePolicy,
    profilePolicy: u.profilePolicy,
    quietFrom: u.quietFrom,
    quietTo: u.quietTo,
  };
}

@Controller()
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  @AllowPending()
  async me(@CurrentUser() user: SessionUser) {
    return toMe((await this.users.findById(user.id))!);
  }

  @Patch('me/settings')
  @HttpCode(200)
  async updateSettings(@CurrentUser() user: SessionUser, @Body() body: UserSettingsInput) {
    return toMe(await this.users.updateSettings(user.id, body ?? {}));
  }

  @Get('users/:id')
  profile(@CurrentUser() user: SessionUser, @Param('id') id: string) {
    return this.users.getProfile(user.id, id);
  }
}
