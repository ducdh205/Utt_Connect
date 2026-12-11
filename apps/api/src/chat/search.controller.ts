import { Controller, Get, Query } from '@nestjs/common';
import type { SessionUser } from '../auth/session.service';
import { CurrentUser } from '../common/decorators/current-user';
import { parseLimit } from './chat.controller';
import { SearchService } from './search.service';

@Controller('search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get('people')
  people(@CurrentUser() user: SessionUser, @Query('q') q?: string) {
    return this.search.people(user.id, typeof q === 'string' ? q : '');
  }

  @Get('messages')
  messages(@CurrentUser() user: SessionUser, @Query('q') q?: string, @Query('cursor') cursor?: string, @Query('limit') limit?: string) {
    return this.search.messages(user.id, typeof q === 'string' ? q : '', { cursor: cursor || undefined, limit: parseLimit(limit) });
  }
}
