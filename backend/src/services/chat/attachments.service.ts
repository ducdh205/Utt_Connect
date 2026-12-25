import { Injectable, Logger } from '@nestjs/common';
import type { AttachmentDto } from '@utt/shared';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../config/prisma.service';
import { StorageService } from '../../config/storage.service';
import type { Attachment, Prisma } from '../../generated/prisma/client';
import { type UploadedFileInfo } from '../../middlewares/file-upload';
import { PHOTO_MIMES, UNUSED_ATTACHMENT } from '../../models/chat.model';
import { visibleListing } from '../../models/market.model';
import { errorMessage, forbidden, invalid, notFound } from '../../utils/errors';
import { imageSize } from '../../utils/image-size';
import { contentDisposition, INLINE_MIMES, sniffMime, type FileContent } from '../../utils/mime';
import { CommunityAccessService } from '../community/community-access.service';
import { GroupAccessService } from '../groups/group-access.service';
import { ChatAccessService } from './chat-access.service';

/** Tệp người dùng tải lên: đính kèm tin nhắn, ảnh bài đăng, ảnh tin bán, ảnh bài Cộng đồng, ảnh hồ sơ, ảnh bìa hội nhóm. */
@Injectable()
export class AttachmentsService {
  private readonly log = new Logger(AttachmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly access: ChatAccessService,
    private readonly groups: GroupAccessService,
    private readonly community: CommunityAccessService,
  ) {}

  async upload(userId: string, file: UploadedFileInfo | undefined): Promise<AttachmentDto> {
    if (!file) throw invalid('Chưa chọn tệp để tải lên.');
    if (file.buffer.length === 0) throw invalid('Tệp rỗng.');
    const name = (file.originalname.normalize('NFC').split(/[\\/]/).pop() ?? '').trim().slice(0, 200) || 'tệp';
    const mime = sniffMime(file.buffer, name);
    const storageKey = `chat/${userId}/${randomUUID()}`;
    await this.storage.put(storageKey, file.buffer, mime);
    return this.prisma.attachment.create({
      data: {
        uploaderId: userId,
        storageKey,
        name,
        mime,
        size: file.buffer.length,
        ...(PHOTO_MIMES.includes(mime) ? imageSize(file.buffer) : null),
      },
      select: { id: true, name: true, mime: true, size: true },
    });
  }

  /** Không kiểm quyền; null nếu không có. */
  findById(id: string): Promise<Attachment | null> {
    return this.prisma.attachment.findUnique({ where: { id } });
  }

  /**
   * Ảnh cho bài đăng hoặc tin bán: do chính người đăng tải lên, chưa dùng ở đâu, đúng png/jpeg (theo nội dung tệp).
   * Đang trong giao dịch thì truyền `db` để không xin thêm kết nối.
   */
  async assertPhotos(userId: string, ids: string[], db: Prisma.TransactionClient = this.prisma): Promise<void> {
    if (ids.length === 0) return;
    const rows = await db.attachment.findMany({
      where: { id: { in: ids }, uploaderId: userId, ...UNUSED_ATTACHMENT },
    });
    if (rows.length !== ids.length || rows.some((r) => !PHOTO_MIMES.includes(r.mime))) {
      throw invalid('Có ảnh không dùng được. Hãy bỏ ảnh đó rồi thêm lại ảnh PNG hoặc JPEG.');
    }
  }

  /**
   * Gắn ảnh vào bài đăng hoặc tin bán, trong giao dịch của người gọi.
   * Cập nhật có điều kiện nên hai lần đăng song song không cùng chiếm một ảnh.
   */
  async claimPhotos(
    tx: Prisma.TransactionClient,
    userId: string,
    ids: string[],
    owner: { postId: string } | { listingId: string } | { communityPostId: string },
  ): Promise<void> {
    if (ids.length === 0) return;
    const claimed = await tx.attachment.updateMany({
      where: { id: { in: ids }, uploaderId: userId, ...UNUSED_ATTACHMENT },
      data: owner,
    });
    if (claimed.count !== ids.length)
      throw invalid(`Ảnh đính kèm đã được dùng cho ${'listingId' in owner ? 'tin' : 'bài'} khác.`);
  }

  /**
   * Xóa khỏi kho tệp của những dòng vừa xóa. Chỉ gọi sau khi giao dịch đã xong. Kho lỗi thì chỉ ghi log: dòng đã mất nên
   * không ai mở được tệp nữa, còn sót thì chỉ tốn chỗ.
   */
  async removeFiles(files: { storageKey: string }[]): Promise<void> {
    const removed = await Promise.allSettled(files.map((f) => this.storage.remove(f.storageKey)));
    for (const r of removed)
      if (r.status === 'rejected') this.log.warn(`Không xóa được tệp trong kho: ${errorMessage(r.reason)}`);
  }

  async urlFor(userId: string, id: string): Promise<{ url: string }> {
    const attachment = await this.findAccessible(userId, id);
    return { url: `/api/attachments/${attachment.id}/content` };
  }

  /**
   * `cacheable`: ảnh bài viết ai đăng nhập cũng xem được và không bao giờ đổi, nên trình duyệt giữ lại được.
   * Ảnh trong nhóm riêng tư, nhóm ẩn thì không: rời nhóm là phải hết xem được.
   */
  async open(userId: string, id: string): Promise<FileContent & { cacheable: boolean }> {
    const { storageKey, mime, size, name, post } = await this.findAccessible(userId, id);
    const disposition = contentDisposition(INLINE_MIMES.has(mime) ? 'inline' : 'attachment', name);
    const cacheable = !!post && (!post.group || post.group.visibility === 'PUBLIC');
    return { stream: await this.storage.getStream(storageKey), mime, size, disposition, cacheable };
  }

  /**
   * Ai xem được tệp: tệp trong tin nhắn thì theo quyền đọc hội thoại; ảnh bài đăng và ảnh tin bán thì theo quyền xem bài,
   * xem tin; ảnh hồ sơ thì mọi người đã đăng nhập; ảnh bìa hội nhóm thì người xem được trang giới thiệu nhóm; ảnh bài
   * Cộng đồng thì CommunityAccessService trả lời; tệp chưa gửi thì chỉ người tải lên.
   */
  private async findAccessible(userId: string, id: string) {
    const attachment = await this.prisma.attachment.findUnique({
      where: { id },
      include: {
        post: { select: { id: true, hiddenAt: true, group: { select: { visibility: true } } } },
        listing: { select: { id: true, hiddenAt: true } },
        message: { select: { hiddenAt: true, conversationId: true } },
      },
    });
    if (!attachment) throw notFound('Không tìm thấy tệp này.');
    const { post, listing, message, profileUserId, coverGroupId, communityPostId, uploaderId } = attachment;
    if (communityPostId) {
      if (!(await this.community.canSeePhoto(userId, communityPostId))) throw notFound('Không tìm thấy tệp này.');
      return attachment;
    }
    if (coverGroupId) {
      if (!(await this.groups.findGroup(userId, coverGroupId))) throw notFound('Không tìm thấy tệp này.');
      return attachment;
    }
    const owner = post ?? listing ?? (profileUserId ? null : message);
    if (owner?.hiddenAt) throw notFound('Không tìm thấy tệp này.');
    if (post && !(await this.groups.canSeePost(userId, post.id))) throw notFound('Không tìm thấy tệp này.');
    if (listing && !(await this.prisma.listing.count({ where: { id: listing.id, ...visibleListing(userId) } })))
      throw notFound('Không tìm thấy tệp này.');
    if (post || listing || profileUserId) return attachment;
    if (message) await this.access.assertCanRead(userId, message.conversationId);
    else if (uploaderId !== userId) throw forbidden('Bạn không có quyền xem tệp này.');
    return attachment;
  }
}
