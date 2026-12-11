import { Injectable } from '@nestjs/common';
import type { AttachmentDto } from '@utt/shared';
import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { AppError } from '../common/errors';
import type { UploadedFileInfo } from '../common/file-upload';
import { PrismaService } from '../common/prisma.service';
import { StorageService } from '../common/storage.service';
import { ChatService } from './chat.service';
import { INLINE_MIMES, contentDisposition, sniffMime } from '../common/mime';
import type { Prisma } from '../generated/prisma/client';
import type { ListingAccess, PostAccess } from './post-access';

const POST_IMAGE_MIMES = new Set(['image/png', 'image/jpeg']);

export interface AttachmentContent {
  stream: Readable;
  mime: string;
  size: number;
  disposition: string;
}

@Injectable()
export class AttachmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly chat: ChatService,
  ) {}

  private posts?: PostAccess;
  private listings?: ListingAccess;

  /** Module feed đăng ký cổng quyền xem ảnh bài đăng lúc khởi động (tránh phụ thuộc vòng chat ↔ feed). */
  registerPostAccess(access: PostAccess): void {
    this.posts = access;
  }

  /** Module market đăng ký cổng quyền xem ảnh tin bán hàng lúc khởi động. */
  registerListingAccess(access: ListingAccess): void {
    this.listings = access;
  }

  async upload(userId: string, file: UploadedFileInfo | undefined): Promise<AttachmentDto> {
    if (!file) throw new AppError(422, 'VALIDATION', 'Chưa chọn tệp để tải lên.');
    if (file.buffer.length === 0) throw new AppError(422, 'VALIDATION', 'Tệp rỗng.');
    const name = (file.originalname.normalize('NFC').split(/[\\/]/).pop() ?? '').trim().slice(0, 200) || 'tệp';
    const mime = sniffMime(file.buffer, name);
    const storageKey = `chat/${userId}/${randomUUID()}`;
    await this.storage.put(storageKey, file.buffer, mime);
    const row = await this.prisma.attachment.create({
      data: { uploaderId: userId, storageKey, name, mime, size: file.buffer.length },
    });
    return { id: row.id, name: row.name, mime: row.mime, size: row.size };
  }

  /** Thông tin tệp (kể cả khóa kho) cho việc sao chép sang tài liệu; không kiểm quyền. null nếu không có. */
  async getForCopy(id: string) {
    const a = await this.prisma.attachment.findUnique({ where: { id } });
    return a ? { id: a.id, name: a.name, mime: a.mime, size: a.size, storageKey: a.storageKey, messageId: a.messageId } : null;
  }

  /** Ảnh cho bài đăng: của chính người đăng, chưa dùng ở đâu, đúng png/jpeg (theo nội dung). Sai → 422. */
  async assertPostImages(userId: string, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const rows = await this.prisma.attachment.findMany({ where: { id: { in: ids } } });
    const ok =
      rows.length === ids.length &&
      rows.every((r) => r.uploaderId === userId && r.messageId === null && r.postId === null && r.listingId === null && r.profileUserId === null && POST_IMAGE_MIMES.has(r.mime));
    if (!ok) throw new AppError(422, 'VALIDATION', 'Ảnh đính kèm không hợp lệ: chỉ nhận ảnh PNG hoặc JPEG do bạn tải lên và chưa dùng.');
  }

  /** Gắn ảnh vào bài trong giao dịch của người gọi; cập nhật có điều kiện nên hai lần đăng song song không cùng chiếm một ảnh. */
  async claimForPost(tx: Prisma.TransactionClient, userId: string, postId: string, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const claimed = await tx.attachment.updateMany({
      where: { id: { in: ids }, uploaderId: userId, messageId: null, postId: null, listingId: null, profileUserId: null },
      data: { postId },
    });
    if (claimed.count !== ids.length) throw new AppError(422, 'VALIDATION', 'Ảnh đính kèm đã được dùng cho bài khác.');
  }

  /** Ảnh cho tin bán hàng: cùng quy tắc với ảnh bài đăng (của người bán, chưa dùng, png/jpeg theo nội dung). */
  assertListingPhotos(userId: string, ids: string[]): Promise<void> {
    return this.assertPostImages(userId, ids);
  }

  async claimForListing(tx: Prisma.TransactionClient, userId: string, listingId: string, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const claimed = await tx.attachment.updateMany({
      where: { id: { in: ids }, uploaderId: userId, messageId: null, postId: null, listingId: null, profileUserId: null },
      data: { listingId },
    });
    if (claimed.count !== ids.length) throw new AppError(422, 'VALIDATION', 'Ảnh đính kèm đã được dùng cho tin khác.');
  }

  /** Tệp đã gửi: ai đọc được hội thoại (cùng quy tắc với tin nhắn, kể cả cựu thành viên lớp đã lưu trữ). Ảnh bài đăng: mọi người dùng đăng nhập khi bài chưa ẩn. Chưa gửi: chỉ người tải lên. */
  private async findAccessible(userId: string, id: string) {
    const att = await this.prisma.attachment.findUnique({ where: { id } });
    if (!att) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tệp này.');
    if (att.postId) {
      if (!(await this.posts?.isPostVisible(att.postId))) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tệp này.');
    } else if (att.listingId) {
      if (!(await this.listings?.isListingVisible(att.listingId))) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tệp này.');
    } else if (att.profileUserId) {
      // Ảnh đại diện, ảnh bìa: ai đăng nhập cũng xem được.
    } else if (att.messageId) {
      const msg = await this.prisma.message.findUnique({ where: { id: att.messageId }, select: { conversationId: true, hiddenAt: true } });
      if (!msg || msg.hiddenAt) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tệp này.');
      await this.chat.assertCanRead(userId, msg.conversationId);
    } else if (att.uploaderId !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền xem tệp này.');
    }
    return att;
  }

  async urlFor(userId: string, id: string): Promise<{ url: string }> {
    const att = await this.findAccessible(userId, id);
    return { url: `/api/attachments/${att.id}/content` };
  }

  async open(userId: string, id: string): Promise<AttachmentContent> {
    const att = await this.findAccessible(userId, id);
    return {
      stream: await this.storage.getStream(att.storageKey),
      mime: att.mime,
      size: att.size,
      disposition: contentDisposition(INLINE_MIMES.has(att.mime) ? 'inline' : 'attachment', att.name),
    };
  }
}
