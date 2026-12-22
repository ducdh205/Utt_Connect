import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, PageQuery } from '../middlewares/decorators';
import { directSchema, pinSchema, type SendMessageInput } from '../models/chat.model';
import { type SessionUser } from '../services/auth/session.service';
import { ConversationsService } from '../services/chat/conversations.service';
import { MessageActionsService } from '../services/chat/message-actions.service';
import { MessagesService } from '../services/chat/messages.service';
import { ReadReceiptsService } from '../services/chat/read-receipts.service';
import { type PageOptions } from '../utils/pagination';
import { parseInput, uuidParam } from '../utils/validation';

const ID = uuidParam();

/** Thao tác trên một tin nhắn đã gửi. */
@Controller('messages')
export class MessagesController {
  constructor(private readonly actions: MessageActionsService) {}

  /** Chuyển tiếp tin sang các hội thoại khác của mình. */
  @Post(':id/forward')
  async forward(
    @CurrentUser() user: SessionUser,
    @Param('id', ID) id: string,
    @Body() body: { conversationIds?: unknown } | undefined,
  ) {
    return { items: await this.actions.forwardMessage(user.id, id, body?.conversationIds), nextCursor: null };
  }

  /** Người gửi sửa nội dung tin của mình (trong 24 giờ). */
  @Patch(':id')
  edit(@CurrentUser() user: SessionUser, @Param('id', ID) id: string, @Body() body: { body?: unknown } | undefined) {
    return this.actions.editMessage(user.id, id, body?.body);
  }

  /** Người gửi thu hồi tin của mình (trong 24 giờ). */
  @Delete(':id')
  @HttpCode(200)
  async recall(@CurrentUser() user: SessionUser, @Param('id', ID) id: string) {
    await this.actions.recallMessage(user.id, id);
    return { ok: true };
  }

  @Post(':id/pin')
  @HttpCode(200)
  async pin(@CurrentUser() user: SessionUser, @Param('id', ID) id: string, @Body() body: unknown) {
    const { pinned } = parseInput(pinSchema, body ?? {});
    await this.actions.pinMessage(user.id, id, pinned);
    return { ok: true, pinned };
  }
}

/** Danh sách hội thoại và tin nhắn trong hội thoại. */
@Controller('conversations')
export class ConversationsController {
  constructor(
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
    private readonly actions: MessageActionsService,
    private readonly receipts: ReadReceiptsService,
  ) {}

  @Get()
  list(@CurrentUser() user: SessionUser, @PageQuery() page: PageOptions) {
    return this.conversations.listConversations(user.id, page);
  }

  @Post('direct')
  @HttpCode(200)
  openDirect(@CurrentUser() user: SessionUser, @Body() body: unknown) {
    const { userId } = parseInput(directSchema, body ?? {});
    return this.conversations.openDirect(user.id, userId);
  }

  @Get(':id/messages')
  listMessages(
    @CurrentUser() user: SessionUser,
    @Param('id') id: string,
    @PageQuery() page: PageOptions,
    @Query('after') after?: string,
  ) {
    return this.messages.listMessages(user.id, id, { ...page, after: after || undefined });
  }

  @Post(':id/messages')
  send(
    @CurrentUser() user: SessionUser,
    @Param('id') id: string,
    @Body() body: Omit<SendMessageInput, 'conversationId'>,
  ) {
    return this.messages.sendMessage(user.id, { ...body, conversationId: id });
  }

  @Get(':id/pinned')
  listPinned(@CurrentUser() user: SessionUser, @Param('id') id: string) {
    return this.actions.listPinned(user.id, id);
  }

  @Get(':id/messages/:mid/reads')
  listReaders(@CurrentUser() user: SessionUser, @Param('id') id: string, @Param('mid') messageId: string) {
    return this.receipts.listReaders(user.id, id, messageId);
  }
}
