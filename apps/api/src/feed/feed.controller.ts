import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import type { SessionUser } from '../auth/session.service';
import { parseLimit } from '../chat/chat.controller';
import { CurrentUser } from '../common/decorators/current-user';
import { AppError } from '../common/errors';
import { FeedService } from './feed.service';

const UUID = new ParseUUIDPipe({
  exceptionFactory: () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy bài viết này.'),
});

const USER_UUID = new ParseUUIDPipe({
  exceptionFactory: () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng này.'),
});

@Controller()
export class FeedController {
  constructor(private readonly feed: FeedService) {}

  @Get('feed')
  list(
    @CurrentUser() user: SessionUser,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
    @Query('topic') topic?: string,
    @Query('departmentId') departmentId?: string,
  ) {
    return this.feed.listFeed(user.id, {
      cursor: cursor || undefined,
      limit: parseLimit(limit),
      topic: topic || undefined,
      departmentId: departmentId || undefined,
    });
  }

  @Get('users/:id/posts')
  userPosts(@CurrentUser() user: SessionUser, @Param('id', USER_UUID) id: string, @Query('cursor') cursor?: string, @Query('limit') limit?: string) {
    return this.feed.listUserPosts(user.id, id, { cursor: cursor || undefined, limit: parseLimit(limit) });
  }

  @Post('posts')
  create(@CurrentUser() user: SessionUser, @Body() body: Record<string, unknown> | undefined) {
    const b = body ?? {};
    return this.feed.createPost(user.id, {
      body: b.body,
      topic: b.topic,
      departmentId: typeof b.departmentId === 'string' ? b.departmentId : null,
      pageId: typeof b.pageId === 'string' ? b.pageId : null,
      imageIds: b.imageIds,
    });
  }

  @Get('search/posts')
  searchPosts(@CurrentUser() user: SessionUser, @Query('q') q?: string, @Query('cursor') cursor?: string, @Query('limit') limit?: string) {
    return this.feed.searchPosts(user.id, typeof q === 'string' ? q : '', { cursor: cursor || undefined, limit: parseLimit(limit) });
  }

  @Get('posts/:id')
  get(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    return this.feed.getPost(user.id, id);
  }

  @Patch('posts/:id')
  update(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string, @Body() body: Record<string, unknown> | undefined) {
    return this.feed.updatePost(user.id, id, { body: body?.body, topic: body?.topic });
  }

  @Delete('posts/:id')
  @HttpCode(200)
  async remove(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    await this.feed.deletePost(user.id, id);
    return { ok: true };
  }

  @Post('posts/:id/react')
  @HttpCode(200)
  react(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string, @Body() body: { kind?: unknown } | undefined) {
    return this.feed.react(user.id, id, body?.kind);
  }

  @Delete('posts/:id/react')
  @HttpCode(200)
  unreact(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    return this.feed.unreact(user.id, id);
  }

  @Post('posts/:id/comments')
  comment(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string, @Body() body: { body?: unknown } | undefined) {
    return this.feed.comment(user.id, id, body?.body);
  }

  @Get('posts/:id/comments')
  comments(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string, @Query('cursor') cursor?: string, @Query('limit') limit?: string) {
    return this.feed.listComments(user.id, id, { cursor: cursor || undefined, limit: parseLimit(limit) });
  }
}
