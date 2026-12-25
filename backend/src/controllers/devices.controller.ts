import { Controller, Delete, Get, Headers, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../middlewares/decorators';
import { DevicesService } from '../services/auth/devices.service';
import { type SessionUser } from '../services/auth/session.service';

@Controller('me/devices')
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  @Get()
  async list(@CurrentUser() user: SessionUser, @Headers('user-agent') userAgent?: string) {
    return { items: await this.devices.list(user, userAgent) };
  }

  @Post('logout-others')
  @HttpCode(200)
  async logoutOthers(@CurrentUser() user: SessionUser) {
    await this.devices.logoutOthers(user);
    return { ok: true };
  }

  @Delete(':id')
  async logout(@CurrentUser() user: SessionUser, @Param('id') id: string) {
    await this.devices.logout(user, id);
    return { ok: true };
  }
}
