import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser, PageQuery } from '../middlewares/decorators';
import { type SessionUser } from '../services/auth/session.service';
import { SearchService } from '../services/chat/search.service';
import { type PageOptions } from '../utils/pagination';

@Controller('search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get('people')
  people(@CurrentUser() user: SessionUser, @Query('q') q?: string) {
    return this.search.people(user.id, typeof q === 'string' ? q : '');
  }

  @Get('messages')
  messages(@CurrentUser() user: SessionUser, @PageQuery() page: PageOptions, @Query('q') q?: string) {
    return this.search.messages(user.id, typeof q === 'string' ? q : '', page);
  }
}
