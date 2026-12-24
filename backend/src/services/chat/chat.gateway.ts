import { Inject, Logger, type OnModuleDestroy } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import {
  CHAT_EVENTS,
  SOCKET_EVENTS,
  type ChatMemberAddedEvent,
  type ChatMemberRemovedEvent,
  type ChatMessageCreatedEvent,
  type ErrorCode,
  type MessageDto,
  type MessageHiddenEvent,
  type MessageUpdatedPayload,
} from '@utt/shared';
import type { Server, Socket } from 'socket.io';
import { ENV, type Env } from '../../config/env';
import { type SendMessageInput } from '../../models/chat.model';
import { AppError, errorMessage, errorStack, invalid } from '../../utils/errors';
import { AUTH_LOGOUT_EVENT, SessionService, type AuthLogoutEvent, type SessionUser } from '../auth/session.service';
import { ChatAccessService } from './chat-access.service';
import { MessagesService } from './messages.service';
import { ReadReceiptsService } from './read-receipts.service';
import { authenticateHandshake, isAllowedOrigin } from './socket-auth';

type ErrorAck = { ok: false; code: ErrorCode; message: string };
type SendAck = { ok: true; message: MessageDto } | ErrorAck;
type ReadAck = { ok: true } | ErrorAck;

const userRoom = (id: string) => `user:${id}`;
const convRoom = (id: string) => `conv:${id}`;
const sidRoom = (sid: string) => `sid:${sid}`;

/** Quét lại mọi socket định kỳ: phiên hết hạn hoặc tài khoản bị chuyển PENDING thì ngắt. */
const REVALIDATE_INTERVAL_MS = 5 * 60 * 1000;
const MAX_TIMER_MS = 2 ** 31 - 1;
const UNAUTH_ACK: ErrorAck = {
  ok: false,
  code: 'UNAUTHENTICATED',
  message: 'Phiên đăng nhập đã hết hạn, hãy đăng nhập lại.',
};

@WebSocketGateway()
export class ChatGateway implements OnGatewayInit, OnModuleDestroy {
  private readonly logger = new Logger('ChatGateway');
  private sweep: ReturnType<typeof setInterval> | null = null;
  @WebSocketServer() server!: Server;

  constructor(
    private readonly sessions: SessionService,
    private readonly access: ChatAccessService,
    private readonly messages: MessagesService,
    private readonly receipts: ReadReceiptsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Kiểm tra Origin, xác thực bằng cookie `sid`, vào phòng trước khi báo "connect". */
  afterInit(server: Server) {
    server.use((socket, next) => {
      if (!isAllowedOrigin(socket.handshake.headers.origin, this.env)) return next(new Error('FORBIDDEN_ORIGIN'));
      authenticateHandshake(this.sessions, socket.handshake.headers.cookie)
        .then(async (user) => {
          if (!user) return next(new Error('UNAUTHENTICATED'));
          socket.data.user = user;
          const convIds = await this.access.listActiveConversationIds(user.id);
          await socket.join([userRoom(user.id), sidRoom(user.sid), ...convIds.map(convRoom)]);
          // Vào phòng rồi mới kiểm lại: phiên bị hủy trong lúc bắt tay thì sự kiện đăng xuất chưa thấy socket này.
          if (!(await this.armExpiry(socket, user.sid))) return next(new Error('UNAUTHENTICATED'));
          next();
        })
        .catch((e: unknown) => {
          this.logger.error(errorMessage(e));
          // Lỗi nội bộ không phải phiên hỏng: báo riêng để client nối lại thay vì đăng xuất.
          next(new Error('HANDSHAKE_FAILED'));
        });
    });
    this.sweep = setInterval(() => void this.revalidateAll(), REVALIDATE_INTERVAL_MS);
    this.sweep.unref();
  }

  onModuleDestroy() {
    if (this.sweep) clearInterval(this.sweep);
  }

  /** Hẹn ngắt đúng lúc phiên hết hạn (xóa hẹn khi socket ngắt). Trả false nếu không còn phiên. */
  private async armExpiry(socket: Socket, sid: string): Promise<boolean> {
    const ttl = await this.sessions.ttlSeconds(sid);
    if (ttl === null) return false;
    const timer = setTimeout(() => void this.revalidate(socket), Math.min(ttl * 1000, MAX_TIMER_MS));
    timer.unref();
    socket.once('disconnect', () => clearTimeout(timer));
    return true;
  }

  /** Phiên còn sống và không PENDING thì true; ngược lại ngắt socket và trả false. */
  private async revalidate(socket: Socket): Promise<boolean> {
    const current = socket.data.user as SessionUser | undefined;
    if (!current || socket.disconnected) return false;
    const user = await this.sessions.get(current.sid).catch(() => current);
    if (!user || user.status === 'PENDING') {
      // Chờ một chút để ack UNAUTHENTICATED kịp tới client trước khi đóng.
      setTimeout(() => socket.disconnect(true), 50);
      return false;
    }
    socket.data.user = user;
    return true;
  }

  private async revalidateAll() {
    for (const socket of this.server.sockets.sockets.values()) await this.revalidate(socket);
  }

  /** Lỗi nghiệp vụ trả nguyên cho client; lỗi khác thì ghi log và trả câu chung. */
  private toErrorAck(e: unknown): ErrorAck {
    if (e instanceof AppError) return { ok: false, code: e.code, message: e.message };
    this.logger.error(errorStack(e));
    return { ok: false, code: 'INTERNAL', message: 'Đã có lỗi xảy ra, vui lòng thử lại' };
  }

  emitToConversation(conversationId: string, event: string, data: unknown) {
    this.server.to(convRoom(conversationId)).emit(event, data);
  }

  emitToUser(userId: string, event: string, data: unknown) {
    this.server.to(userRoom(userId)).emit(event, data);
  }

  @SubscribeMessage(SOCKET_EVENTS.clientToServer.messageSend)
  async onSend(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<SendAck> {
    if (!(await this.revalidate(socket))) return UNAUTH_ACK;
    const user = socket.data.user as SessionUser;
    try {
      const { senderId: _ignored, ...input } = (body ?? {}) as SendMessageInput & { senderId?: unknown };
      return { ok: true, message: await this.messages.sendMessage(user.id, input) };
    } catch (e) {
      return this.toErrorAck(e);
    }
  }

  @SubscribeMessage(SOCKET_EVENTS.clientToServer.messageRead)
  async onRead(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<ReadAck> {
    if (!(await this.revalidate(socket))) return UNAUTH_ACK;
    const user = socket.data.user as SessionUser;
    const { conversationId, messageId } = (body ?? {}) as { conversationId?: unknown; messageId?: unknown };
    try {
      if (typeof conversationId !== 'string' || typeof messageId !== 'string') {
        throw invalid('Dữ liệu không hợp lệ.');
      }
      await this.receipts.markRead(user.id, conversationId, messageId);
      return { ok: true };
    } catch (e) {
      return this.toErrorAck(e);
    }
  }

  @OnEvent(CHAT_EVENTS.messageCreated)
  onMessageCreated({ message }: ChatMessageCreatedEvent) {
    this.emitToConversation(message.conversationId, SOCKET_EVENTS.serverToClient.messageNew, message);
  }

  /** Tin bị kiểm duyệt ẩn: báo cho mọi client trong phòng để bỏ tin khỏi màn hình. */
  @OnEvent(CHAT_EVENTS.messageHidden)
  onMessageHidden({ conversationId, messageId }: MessageHiddenEvent) {
    this.emitToConversation(conversationId, SOCKET_EVENTS.serverToClient.messageUpdated, {
      id: messageId,
      conversationId,
      hidden: true,
    } satisfies MessageUpdatedPayload);
  }

  /** Tin được ghim/bỏ ghim hoặc bình chọn có phiếu mới: báo cho mọi client trong phòng. */
  @OnEvent(CHAT_EVENTS.messageUpdated)
  onMessageUpdated(payload: MessageUpdatedPayload) {
    this.emitToConversation(payload.conversationId, SOCKET_EVENTS.serverToClient.messageUpdated, payload);
  }

  /** Hội thoại mới hoặc mới vào lại: đưa các socket đang nối của người đó vào phòng, rồi báo để client nạp lại danh sách. */
  @OnEvent(CHAT_EVENTS.memberAdded)
  onMemberAdded({ conversationId, userId }: ChatMemberAddedEvent) {
    this.server.in(userRoom(userId)).socketsJoin(convRoom(conversationId));
    this.emitToUser(userId, SOCKET_EVENTS.serverToClient.conversationNew, { conversationId });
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
