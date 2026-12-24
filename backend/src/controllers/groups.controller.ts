import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, PageQuery } from '../middlewares/decorators';
import { type SessionUser } from '../services/auth/session.service';
import { memberIdSchema } from '../models/group.model';
import { GroupMembersService } from '../services/groups/group-members.service';
import { GroupPostsService } from '../services/groups/group-posts.service';
import { SocialGroupsService } from '../services/groups/social-groups.service';
import { type PageOptions } from '../utils/pagination';
import { parseInput, uuidParam } from '../utils/validation';

const GROUP_ID = uuidParam('Không tìm thấy nhóm này.');
const USER_ID = uuidParam('Không tìm thấy người dùng này.');
const POST_ID = uuidParam('Không tìm thấy bài viết này.');
const OK = { ok: true };

/** Hội nhóm do người dùng tự lập. */
@Controller('groups')
export class SocialGroupsController {
  constructor(
    private readonly groups: SocialGroupsService,
    private readonly members: GroupMembersService,
    private readonly posts: GroupPostsService,
  ) {}

  @Post()
  create(@CurrentUser() user: SessionUser, @Body() body: unknown) {
    return this.groups.create(user.id, body);
  }

  @Get()
  discover(@CurrentUser() user: SessionUser, @PageQuery() page: PageOptions, @Query('q') q?: string) {
    return this.groups.discover(user.id, { ...page, q: typeof q === 'string' ? q : undefined });
  }

  @Get('mine')
  mine(@CurrentUser() user: SessionUser) {
    return this.groups.mine(user.id);
  }

  @Get(':id')
  get(@CurrentUser() user: SessionUser, @Param('id', GROUP_ID) id: string) {
    return this.groups.get(user.id, id);
  }

  @Patch(':id')
  update(@CurrentUser() user: SessionUser, @Param('id', GROUP_ID) id: string, @Body() body: unknown) {
    return this.groups.update(user.id, id, body);
  }

  /** Giải tán là mất hẳn; `name` là tên nhóm gõ lại để xác nhận. */
  @Delete(':id')
  @HttpCode(200)
  async disband(
    @CurrentUser() user: SessionUser,
    @Param('id', GROUP_ID) id: string,
    @Body() body: { name?: unknown } | undefined,
  ) {
    await this.groups.disband(user.id, id, body?.name);
    return OK;
  }

  /** Mức thông báo của nhóm này, chỉ cho người đang đăng nhập. */
  @Patch(':id/notify')
  setNotify(@CurrentUser() user: SessionUser, @Param('id', GROUP_ID) id: string, @Body() body: unknown) {
    return this.members.setNotify(user.id, id, body);
  }

  // ---------- thành viên ----------

  @Post(':id/join')
  @HttpCode(200)
  join(@CurrentUser() user: SessionUser, @Param('id', GROUP_ID) id: string) {
    return this.members.join(user.id, id);
  }

  /** Rời nhóm, hủy yêu cầu hoặc từ chối lời mời; `status` là trạng thái đang thấy. */
  @Delete(':id/join')
  @HttpCode(200)
  async leave(
    @CurrentUser() user: SessionUser,
    @Param('id', GROUP_ID) id: string,
    @Body() body: { status?: unknown } | undefined,
  ) {
    await this.members.leave(user.id, id, body?.status);
    return OK;
  }

  @Get(':id/members')
  listMembers(
    @CurrentUser() user: SessionUser,
    @Param('id', GROUP_ID) id: string,
    @PageQuery() page: PageOptions,
    @Query('status') status?: string,
  ) {
    return this.members.list(user.id, id, { ...page, status });
  }

  @Post(':id/invites')
  @HttpCode(200)
  async invite(@CurrentUser() user: SessionUser, @Param('id', GROUP_ID) id: string, @Body() body: unknown) {
    await this.members.invite(user.id, id, parseInput(memberIdSchema, body).userId);
    return OK;
  }

  @Post(':id/transfer')
  @HttpCode(200)
  async transfer(@CurrentUser() user: SessionUser, @Param('id', GROUP_ID) id: string, @Body() body: unknown) {
    await this.members.transfer(user.id, id, parseInput(memberIdSchema, body).userId);
    return OK;
  }

  @Post(':id/members/:userId/approve')
  @HttpCode(200)
  async approveMember(
    @CurrentUser() user: SessionUser,
    @Param('id', GROUP_ID) id: string,
    @Param('userId', USER_ID) userId: string,
  ) {
    await this.members.approve(user.id, id, userId);
    return OK;
  }

  @Post(':id/members/:userId/ban')
  @HttpCode(200)
  async ban(
    @CurrentUser() user: SessionUser,
    @Param('id', GROUP_ID) id: string,
    @Param('userId', USER_ID) userId: string,
  ) {
    await this.members.ban(user.id, id, userId);
    return OK;
  }

  @Patch(':id/members/:userId')
  async setRole(
    @CurrentUser() user: SessionUser,
    @Param('id', GROUP_ID) id: string,
    @Param('userId', USER_ID) userId: string,
    @Body() body: { role?: unknown } | undefined,
  ) {
    await this.members.setRole(user.id, id, userId, body?.role);
    return OK;
  }

  /** Mời ra, từ chối yêu cầu, rút lời mời hoặc bỏ cấm, tùy `status` đang thấy. */
  @Delete(':id/members/:userId')
  @HttpCode(200)
  async removeMember(
    @CurrentUser() user: SessionUser,
    @Param('id', GROUP_ID) id: string,
    @Param('userId', USER_ID) userId: string,
    @Body() body: { status?: unknown } | undefined,
  ) {
    await this.members.remove(user.id, id, userId, body?.status);
    return OK;
  }

  // ---------- bài viết ----------

  @Post(':id/posts')
  createPost(
    @CurrentUser() user: SessionUser,
    @Param('id', GROUP_ID) id: string,
    @Body() body: Record<string, unknown> | undefined,
  ) {
    return this.posts.create(user.id, id, { topic: body?.topic, body: body?.body, imageIds: body?.imageIds });
  }

  @Get(':id/posts')
  listPosts(@CurrentUser() user: SessionUser, @Param('id', GROUP_ID) id: string, @PageQuery() page: PageOptions) {
    return this.posts.list(user.id, id, page);
  }

  @Get(':id/posts/pinned')
  listPinned(@CurrentUser() user: SessionUser, @Param('id', GROUP_ID) id: string) {
    return this.posts.listPinned(user.id, id);
  }

  @Get(':id/posts/pending')
  listPending(@CurrentUser() user: SessionUser, @Param('id', GROUP_ID) id: string, @PageQuery() page: PageOptions) {
    return this.posts.listPending(user.id, id, page);
  }

  @Get(':id/images')
  listImages(@CurrentUser() user: SessionUser, @Param('id', GROUP_ID) id: string, @PageQuery() page: PageOptions) {
    return this.posts.listImages(user.id, id, page);
  }

  /** Thân yêu cầu là chủ đề và nội dung đang nhìn, để không duyệt nhầm bản vừa đổi. */
  @Post(':id/posts/:postId/approve')
  @HttpCode(200)
  async approvePost(
    @CurrentUser() user: SessionUser,
    @Param('id', GROUP_ID) id: string,
    @Param('postId', POST_ID) postId: string,
    @Body() seen: unknown,
  ) {
    await this.posts.settle(user.id, id, postId, 'approve', seen);
    return OK;
  }

  @Post(':id/posts/:postId/reject')
  @HttpCode(200)
  async rejectPost(
    @CurrentUser() user: SessionUser,
    @Param('id', GROUP_ID) id: string,
    @Param('postId', POST_ID) postId: string,
    @Body() seen: unknown,
  ) {
    await this.posts.settle(user.id, id, postId, 'reject', seen);
    return OK;
  }

  @Post(':id/posts/:postId/pin')
  @HttpCode(200)
  async pin(
    @CurrentUser() user: SessionUser,
    @Param('id', GROUP_ID) id: string,
    @Param('postId', POST_ID) postId: string,
  ) {
    await this.posts.pin(user.id, id, postId);
    return OK;
  }

  @Delete(':id/posts/:postId/pin')
  @HttpCode(200)
  async unpin(
    @CurrentUser() user: SessionUser,
    @Param('id', GROUP_ID) id: string,
    @Param('postId', POST_ID) postId: string,
  ) {
    await this.posts.unpin(user.id, id, postId);
    return OK;
  }
}
