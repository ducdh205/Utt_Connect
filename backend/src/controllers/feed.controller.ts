import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, PageQuery } from '../middlewares/decorators';
import { type SessionUser } from '../services/auth/session.service';
import { CommentsService } from '../services/feed/comments.service';
import { PostsService } from '../services/feed/posts.service';
import { ReactionsService } from '../services/feed/reactions.service';
import { type PageOptions } from '../utils/pagination';
import { uuidParam } from '../utils/validation';

const POST_ID = uuidParam('Không tìm thấy bài viết này.');

const USER_ID = uuidParam('Không tìm thấy người dùng này.');

@Controller()
export class FeedController {
  constructor(
    private readonly posts: PostsService,
    private readonly comments: CommentsService,
    private readonly reactions: ReactionsService,
  ) {}

  @Get('feed')
  list(
    @CurrentUser() user: SessionUser,
    @PageQuery() page: PageOptions,
    @Query('topic') topic?: string,
    @Query('departmentId') departmentId?: string,
  ) {
    return this.posts.listFeed(user.id, {
      ...page,
      topic: topic || undefined,
      departmentId: departmentId || undefined,
    });
  }

  @Get('feed/new-count')
  newCount(@CurrentUser() user: SessionUser, @Query('after') after?: string, @Query('topic') topic?: string) {
    return this.posts.countNewPosts(user.id, { after: after || undefined, topic: topic || undefined });
  }

  @Get('users/:id/posts')
  userPosts(@CurrentUser() user: SessionUser, @Param('id', USER_ID) id: string, @PageQuery() page: PageOptions) {
    return this.posts.listUserPosts(user.id, id, page);
  }

  @Post('posts')
  create(@CurrentUser() user: SessionUser, @Body() body: Record<string, unknown> | undefined) {
    return this.posts.createPost(user.id, {
      body: body?.body,
      topic: body?.topic,
      departmentId: typeof body?.departmentId === 'string' ? body.departmentId : null,
      pageId: typeof body?.pageId === 'string' ? body.pageId : null,
      imageIds: body?.imageIds,
    });
  }

  @Get('search/posts')
  searchPosts(@CurrentUser() user: SessionUser, @PageQuery() page: PageOptions, @Query('q') q?: string) {
    return this.posts.searchPosts(user.id, typeof q === 'string' ? q : '', page);
  }

  @Get('posts/:id')
  get(@CurrentUser() user: SessionUser, @Param('id', POST_ID) id: string) {
    return this.posts.getPost(user.id, id);
  }

  @Patch('posts/:id')
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', POST_ID) id: string,
    @Body() body: Record<string, unknown> | undefined,
  ) {
    return this.posts.updatePost(user.id, id, { body: body?.body, topic: body?.topic });
  }

  @Delete('posts/:id')
  @HttpCode(200)
  async remove(@CurrentUser() user: SessionUser, @Param('id', POST_ID) id: string) {
    await this.posts.deletePost(user.id, id);
    return { ok: true };
  }

  @Post('posts/:id/react')
  @HttpCode(200)
  react(
    @CurrentUser() user: SessionUser,
    @Param('id', POST_ID) id: string,
    @Body() body: { kind?: unknown } | undefined,
  ) {
    return this.reactions.react(user.id, id, body?.kind);
  }

  @Delete('posts/:id/react')
  @HttpCode(200)
  unreact(@CurrentUser() user: SessionUser, @Param('id', POST_ID) id: string) {
    return this.reactions.unreact(user.id, id);
  }

  @Post('posts/:id/comments')
  comment(
    @CurrentUser() user: SessionUser,
    @Param('id', POST_ID) id: string,
    @Body() body: { body?: unknown } | undefined,
  ) {
    return this.comments.comment(user.id, id, body?.body);
  }

  @Get('posts/:id/comments')
  listComments(@CurrentUser() user: SessionUser, @Param('id', POST_ID) id: string, @PageQuery() page: PageOptions) {
    return this.comments.listComments(user.id, id, page);
  }
}
