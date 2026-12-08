import { Controller, Get } from '@nestjs/common';
import { Roles } from '../common/decorators/roles';

@Controller('admin')
@Roles('ADMIN')
export class AdminController {
  @Get('ping')
  ping() {
    return { ok: true };
  }
}
