import { Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { ConnectedSocket, MessageBody, OnGatewayInit, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import {
  CHAT_EVENTS,
  SOCKET_EVENTS,
  type ChatMemberRemovedEvent,
  type ChatMessageCreatedEvent,
  type ErrorCode,
  type MessageDto,
} from '@utt/shared';
import type { Server, Socket } from 'socket.io';
import { AUTH_LOGOUT_EVENT, SessionService, type AuthLogoutEvent, type SessionUser } from '../auth/session.service';
import { AppError } from '../common/errors';
import { ChatService, type SendMessageInput } from './chat.service';
import { authenticateHandshake } from './socket-auth';

export type SendAck = { ok: true; message: MessageDto } | { ok: false; code: ErrorCode; message: string };
export type OkAck = { ok: true } | { ok: false; code: ErrorCode; message: string };

const userRoom = (id: string) => `user:${id}`;
const convRoom = (id: string) => `conv:${id}`;
const sidRoom = (sid: string) => `sid:${sid}`;

function toAckError(e: unknown): { ok: false; code: ErrorCode; message: string } {
  if (e instanceof AppError) return { ok: false, code: e.code, message: e.message };
  return { ok: false, code: 'INTERNAL', message: 'Đã có lỗi xảy ra, vui lòng thử lại' };
}

@WebSocketGateway()
export class ChatGateway implements OnGatewayInit {
  private readonly logger = new Logger('ChatGateway');
  @WebSocketServer() server!: Server;

  constructor(
    private readonly sessions: SessionService,
    private readonly chat: ChatService,
  ) {}

  /** Xác thực bằng cookie `sid` và vào phòng trước khi báo "connect", nên không có khoảng hở nhận tin sót. */
  afterInit(server: Server) {
    server.use((socket, next) => {
      authenticateHandshake(this.sessions, socket.handshake.headers.cookie)
        .then(async (user) => {
          if (!user) return next(new Error('UNAUTHENTICATED'));
          socket.data.user = user;
          const convIds = await this.chat.listActiveConversationIds(user.id);
          await socket.join([userRoom(user.id), sidRoom(user.sid), ...convIds.map(convRoom)]);
          next();
        })
        .catch((e: unknown) => {
          this.logger.error(e instanceof Error ? e.message : String(e));
          next(new Error('UNAUTHENTICATED'));
        });
    });
  }

  emitToConversation(conversationId: string, event: string, data: unknown) {
    this.server.to(convRoom(conversationId)).emit(event, data);
  }

  emitToUser(userId: string, event: string, data: unknown) {
    this.server.to(userRoom(userId)).emit(event, data);
  }

  @SubscribeMessage(SOCKET_EVENTS.clientToServer.messageSend)
  async onSend(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<SendAck> {
    const user = socket.data.user as SessionUser;
    try {
      const { senderId: _ignored, ...input } = (body ?? {}) as SendMessageInput & { senderId?: unknown };
      return { ok: true, message: await this.chat.sendMessage(user.id, input) };
    } catch (e) {
      if (!(e instanceof AppError)) this.logger.error(e instanceof Error ? (e.stack ?? e.message) : String(e));
      return toAckError(e);
    }
  }

  @SubscribeMessage(SOCKET_EVENTS.clientToServer.messageRead)
  async onRead(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<OkAck> {
    const user = socket.data.user as SessionUser;
    const { conversationId, messageId } = (body ?? {}) as { conversationId?: unknown; messageId?: unknown };
    try {
      if (typeof conversationId !== 'string' || typeof messageId !== 'string') {
        throw new AppError(422, 'VALIDATION', 'Dữ liệu không hợp lệ.');
      }
      await this.chat.markRead(user.id, conversationId, messageId);
      return { ok: true };
    } catch (e) {
      if (!(e instanceof AppError)) this.logger.error(e instanceof Error ? (e.stack ?? e.message) : String(e));
      return toAckError(e);
    }
  }

  @OnEvent(CHAT_EVENTS.messageCreated)
  onMessageCreated({ message }: ChatMessageCreatedEvent) {
    this.emitToConversation(message.conversationId, SOCKET_EVENTS.serverToClient.messageNew, message);
  }

  @OnEvent(CHAT_EVENTS.memberRemoved)
  onMemberRemoved({ conversationId, userId }: ChatMemberRemovedEvent) {
    this.server.in(userRoom(userId)).socketsLeave(convRoom(conversationId));
    this.emitToUser(userId, SOCKET_EVENTS.serverToClient.conversationRemoved, { conversationId });
  }

  @OnEvent(AUTH_LOGOUT_EVENT)
  onLogout({ sid }: AuthLogoutEvent) {
    this.server.in(sidRoom(sid)).disconnectSockets(true);
  }
}
