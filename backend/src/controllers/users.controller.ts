import { Body, Controller, Get, HttpCode, Param, Patch } from '@nestjs/common';
import type { UpdateProfileInput } from '@utt/shared';
import { AllowPending, CurrentUser } from '../middlewares/decorators';
import { toMe, type UserSettingsInput } from '../models/user.model';
import { type SessionUser } from '../services/auth/session.service';
import { RestrictionsService } from '../services/moderation/restrictions.service';
import { ProfilesService } from '../services/users/profiles.service';
import { UsersService } from '../services/users/users.service';

@Controller()
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly profiles: ProfilesService,
    private readonly restrictions: RestrictionsService,
  ) {}

  @Get('me')
  @AllowPending()
  async me(@CurrentUser() user: SessionUser) {
    return toMe((await this.users.findById(user.id))!);
  }

  @Patch('me/settings')
  @HttpCode(200)
  async updateSettings(@CurrentUser() user: SessionUser, @Body() body: UserSettingsInput) {
    return toMe(await this.profiles.updateSettings(user.id, body ?? {}));
  }

  @Patch('me/profile')
  @HttpCode(200)
  updateProfile(@CurrentUser() user: SessionUser, @Body() body: UpdateProfileInput) {
    return this.profiles.updateProfile(user.id, body ?? {});
  }

  @Get('me/restrictions')
  myRestrictions(@CurrentUser() user: SessionUser) {
    return this.restrictions.listMine(user.id);
  }

  @Get('users/:id')
  profile(@CurrentUser() user: SessionUser, @Param('id') id: string) {
    return this.profiles.getProfile(user.id, id);
  }
}
