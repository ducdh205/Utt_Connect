import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import type { SessionUser } from '../auth/session.service';
import { CurrentUser } from '../common/decorators/current-user';
import { AppError } from '../common/errors';
import { parseInput } from '../common/validation';
import { ChatService, type SendMessageInput } from './chat.service';

/** limit trong query: không phải số thì bỏ qua (dùng mặc định). */
export function parseLimit(raw: string | undefined): number | undefined {
  const n = Number(raw);
  return raw && Number.isFinite(n) ? n : undefined;
}

const UUID = new ParseUUIDPipe({
  exceptionFactory: () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy nội dung yêu cầu.'),
});

const directSchema = z.object({ userId: z.string({ error: 'Thiếu người nhận.' }).min(1, 'Thiếu người nhận.') });

const pinSchema = z.object({ pinned: z.boolean({ error: 'Cần có pinned (true/false).' }) });

@Controller('messages')
export class MessagesController {
  constructor(private readonly chat: ChatService) {}

  /** Chuyển tiếp tin sang các hội thoại khác của mình. */
  @Post(':id/forward')
  async forward(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string, @Body() b: { conversationIds?: unknown } | undefined) {
    return { items: await this.chat.forwardMessage(user.id, id, b?.conversationIds), nextCursor: null };
  }

  /** Người gửi sửa nội dung tin của mình (trong 24 giờ). */
  @Patch(':id')
  edit(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string, @Body() b: { body?: unknown } | undefined) {
    return this.chat.editMessage(user.id, id, b?.body);
  }

  /** Người gửi thu hồi tin của mình (trong 24 giờ). */
  @Delete(':id')
  @HttpCode(200)
  async recall(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    await this.chat.recallMessage(user.id, id);
    return { ok: true };
  }

  @Post(':id/pin')
  @HttpCode(200)
  async pin(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    const data = parseInput(pinSchema, body ?? {});
    await this.chat.pinMessage(user.id, id, data.pinned);
    return { ok: true, pinned: data.pinned };
  }
}

@Controller('conversations')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get()
  list(@CurrentUser() user: SessionUser, @Query('cursor') cursor?: string, @Query('limit') limit?: string) {
    return this.chat.listConversations(user.id, { cursor: cursor || undefined, limit: parseLimit(limit) });
  }

  @Post('direct')
  @HttpCode(200)
  openDirect(@CurrentUser() user: SessionUser, @Body() body: unknown) {
    const data = parseInput(directSchema, body ?? {});
    return this.chat.openDirect(user.id, data.userId);
  }

  @Get(':id/messages')
  messages(
    @CurrentUser() user: SessionUser,
    @Param('id') id: string,
    @Query('cursor') cursor?: string,
    @Query('after') after?: string,
    @Query('limit') limit?: string,
  ) {
    return this.chat.listMessages(user.id, id, { cursor: cursor || undefined, after: after || undefined, limit: parseLimit(limit) });
  }

  @Get(':id/pinned')
  pinned(@CurrentUser() user: SessionUser, @Param('id') id: string) {
    return this.chat.listPinned(user.id, id);
  }

  @Get(':id/messages/:mid/reads')
  reads(@CurrentUser() user: SessionUser, @Param('id') id: string, @Param('mid') mid: string) {
    return this.chat.listReaders(user.id, id, mid);
  }

  @Post(':id/messages')
  send(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: Omit<SendMessageInput, 'conversationId'>) {
    return this.chat.sendMessage(user.id, { ...(body ?? {}), conversationId: id });
  }
}
