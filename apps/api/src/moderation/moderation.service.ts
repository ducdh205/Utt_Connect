import { Inject, Injectable } from '@nestjs/common';
import {
  REPORT_REASON_MAX,
  REPORT_TARGET_TYPES,
  RESTRICTION_FEATURES,
  RESTRICTION_LABELS,
  type AuditLogDto,
  type BlockedUserDto,
  type Page,
  type ReportContextDto,
  type ReportDto,
  type ReportTargetPreview,
  type ReportTargetType,
  type RestrictionFeature,
} from '@utt/shared';
import { z } from 'zod';
import { ChatService } from '../chat/chat.service';
import { CLOCK, type Clock } from '../common/clock';
import { AppError } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { DocumentsService } from '../documents/documents.service';
import { decodeCursor, encodeCursor, FeedService } from '../feed/feed.service';
import type { Report } from '../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { formatVn, SafetyService } from './safety.service';

const CONTEXT_BEFORE = 5;
export const REPORT_LIST_DEFAULT_LIMIT = 20;
export const REPORT_LIST_MAX_LIMIT = 50;
const HIDDEN_LABEL = '[Nội dung đã bị ẩn hoặc gỡ]';
const NOT_FOUND_TARGET = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy nội dung cần báo cáo.');
const NOT_FOUND_REPORT = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy báo cáo này.');

/**
 * Cách một loại đối tượng tham gia báo cáo. Module khác (chợ, Việc 11) gọi `registerTarget('LISTING', …)` khi khởi động;
 * chưa đăng ký thì báo cáo loại đó trả 404.
 */
export interface ReportTarget {
  /** Người báo cáo có nhìn thấy đối tượng này không (và nó còn hiển thị). */
  canSee(userId: string, targetId: string): Promise<boolean>;
  preview(targetId: string): Promise<ReportTargetPreview | null>;
  /** Ẩn/gỡ đối tượng; trả về hành động ghi vào nhật ký. Không có hàm này thì loại đó không ẩn được. */
  hide?(actorId: string, targetId: string): Promise<{ action: string; targetType: string }>;
}

const reportSchema = z.object({
  targetType: z.enum(REPORT_TARGET_TYPES, { error: 'Loại nội dung báo cáo không hợp lệ.' }),
  targetId: z.string({ error: 'Thiếu mã nội dung cần báo cáo.' }).min(1, 'Thiếu mã nội dung cần báo cáo.').max(100),
  reason: z
    .string({ error: 'Lý do báo cáo không hợp lệ.' })
    .trim()
    .min(1, 'Hãy nhập lý do báo cáo.')
    .max(REPORT_REASON_MAX, `Lý do báo cáo tối đa ${REPORT_REASON_MAX} ký tự.`),
});
export const RESTRICT_DURATION_HOURS = [1, 24, 72, 168, 720] as const;
const restrictSchema = z.object({
  feature: z.enum(RESTRICTION_FEATURES, { error: 'Tính năng bị hạn chế không hợp lệ.' }),
  until: z.coerce.date({ error: 'Thời điểm hết hạn không hợp lệ.' }),
});

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) throw new AppError(422, 'VALIDATION', r.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ.');
  return r.data;
}

const excerpt = (s: string) => (s.length > 200 ? `${s.slice(0, 200)}…` : s);
const isStaff = (role: string) => role === 'MODERATOR' || role === 'ADMIN';

@Injectable()
export class ModerationService {
  private readonly targets = new Map<string, ReportTarget>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly safety: SafetyService,
    private readonly users: UsersService,
    private readonly chat: ChatService,
    private readonly feed: FeedService,
    private readonly documents: DocumentsService,
    private readonly notifications: NotificationsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {
    this.registerBuiltInTargets();
  }

  registerTarget(type: ReportTargetType, target: ReportTarget): void {
    this.targets.set(type, target);
  }

  // ---------- giao diện theo Việc 8 ----------

  audit(actorId: string, action: string, targetType: string, targetId: string, meta?: Record<string, unknown>): Promise<void> {
    return this.safety.audit(actorId, action, targetType, targetId, meta);
  }

  isBlocked(a: string, b: string): Promise<boolean> {
    return this.safety.isBlocked(a, b);
  }

  /** Hook cho Việc 11: gọi `assertNotRestricted(sellerId, 'SELL')` trước khi đăng tin bán hàng. */
  assertNotRestricted(userId: string, feature: RestrictionFeature): Promise<void> {
    return this.safety.assertNotRestricted(userId, feature);
  }

  // ---------- chặn ----------

  async block(blockerId: string, blockedId: string): Promise<{ created: boolean }> {
    if (blockerId === blockedId) throw new AppError(422, 'VALIDATION', 'Bạn không thể tự chặn mình.');
    if (!(await this.users.findById(blockedId))) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng này.');
    return { created: await this.safety.addBlock(blockerId, blockedId) };
  }

  unblock(blockerId: string, blockedId: string): Promise<void> {
    return this.safety.removeBlock(blockerId, blockedId);
  }

  async listBlocked(blockerId: string): Promise<{ items: BlockedUserDto[] }> {
    const rows = await this.safety.listBlocks(blockerId);
    const names = new Map((await this.users.findByIds(rows.map((r) => r.blockedId))).map((u) => [u.id, u.name]));
    return { items: rows.map((r) => ({ userId: r.blockedId, name: names.get(r.blockedId) ?? '', createdAt: r.createdAt.toISOString() })) };
  }

  // ---------- hạn chế ----------

  async restrict(actorId: string, userId: string, feature: RestrictionFeature, until: Date): Promise<void> {
    const data = parse(restrictSchema, { feature, until });
    const actor = await this.users.findById(actorId);
    if (!actor || !isStaff(actor.role)) throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền hạn chế người dùng.');
    const target = await this.users.findById(userId);
    if (!target) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng này.');
    if (target.role === 'ADMIN' || target.id === actorId) throw new AppError(403, 'FORBIDDEN', 'Không thể hạn chế tài khoản này.');
    if (data.until.getTime() <= this.clock.now().getTime()) throw new AppError(422, 'VALIDATION', 'Thời điểm hết hạn phải ở tương lai.');
    await this.prisma.restriction.create({ data: { userId, feature: data.feature, until: data.until } });
    await this.safety.audit(actorId, 'user.restrict', 'User', userId, { feature: data.feature, until: data.until.toISOString() });
    await this.notifications.notify([userId], 'user.restricted', {
      title: 'Tài khoản của bạn bị hạn chế',
      body: `Bạn bị hạn chế ${RESTRICTION_LABELS[data.feature]} đến ${formatVn(data.until)} giờ VN.`,
      url: '/settings',
    });
  }

  /** `durationHours` (1, 24, 72, 168, 720) tính từ giờ máy chủ; không có thì dùng `until` tuyệt đối (được kiểm ở restrict). */
  untilFrom(input: { until?: unknown; durationHours?: unknown }): unknown {
    if (input.durationHours === undefined || input.durationHours === null) return input.until;
    const h = Number(input.durationHours);
    if (!(RESTRICT_DURATION_HOURS as readonly number[]).includes(h)) {
      throw new AppError(422, 'VALIDATION', 'Thời hạn hạn chế không hợp lệ.');
    }
    return new Date(this.clock.now().getTime() + h * 3_600_000);
  }

  // ---------- báo cáo ----------

  async report(reporterId: string, targetType: ReportTargetType, targetId: string, reason: string): Promise<ReportDto> {
    const data = parse(reportSchema, { targetType, targetId, reason });
    if (data.targetType === 'USER' && data.targetId === reporterId) throw new AppError(422, 'VALIDATION', 'Bạn không thể tự báo cáo mình.');
    const target = this.targets.get(data.targetType);
    if (!target || !(await target.canSee(reporterId, data.targetId))) throw NOT_FOUND_TARGET();
    const lockKey = `report:${reporterId}:${data.targetType}:${data.targetId}`;
    const row = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
      const dup = await tx.report.findFirst({ where: { reporterId, targetType: data.targetType, targetId: data.targetId, status: 'OPEN' }, select: { id: true } });
      if (dup) throw new AppError(409, 'CONFLICT', 'Bạn đã báo cáo nội dung này và báo cáo đang chờ xử lý.');
      return tx.report.create({ data: { reporterId, targetType: data.targetType, targetId: data.targetId, reason: data.reason } });
    });
    return (await this.toReportDtos([row]))[0];
  }

  countOpenReports(): Promise<number> {
    return this.prisma.report.count({ where: { status: 'OPEN' } });
  }

  async listReports(q: { status?: string; cursor?: string; limit?: number } = {}): Promise<Page<ReportDto>> {
    const status = q.status === undefined ? 'OPEN' : parse(z.enum(['OPEN', 'RESOLVED', 'DISMISSED'], { error: 'Trạng thái không hợp lệ.' }), q.status);
    const limit = Math.min(REPORT_LIST_MAX_LIMIT, Math.max(1, Math.floor(q.limit ?? REPORT_LIST_DEFAULT_LIMIT)));
    const cursor = q.cursor ? decodeCursor(q.cursor) : null;
    const rows = await this.prisma.report.findMany({
      where: {
        status,
        ...(cursor ? { OR: [{ createdAt: { lt: cursor.createdAt } }, { createdAt: cursor.createdAt, id: { lt: cursor.id } }] } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const items = rows.slice(0, limit);
    return {
      items: await this.toReportDtos(items),
      nextCursor: rows.length > limit ? encodeCursor(items[items.length - 1].createdAt, items[items.length - 1].id) : null,
    };
  }

  /** Tin bị báo cáo và 5 tin liền trước. Chỉ báo cáo MESSAGE; việc xem được ghi vào nhật ký. */
  async getContext(actorId: string, reportId: string): Promise<ReportContextDto> {
    const report = await this.requireReport(reportId);
    if (report.targetType !== 'MESSAGE') throw new AppError(409, 'CONFLICT', 'Báo cáo này không phải về tin nhắn.');
    const ctx = await this.chat.getMessageContext(report.targetId, CONTEXT_BEFORE);
    await this.safety.audit(actorId, 'report.context_view', 'Report', reportId, { messageId: report.targetId });
    return ctx;
  }

  /** Ẩn hoặc gỡ nội dung bị báo cáo rồi đóng báo cáo (và các báo cáo mở khác về cùng nội dung). */
  async hideTarget(actorId: string, reportId: string, note?: string): Promise<ReportDto> {
    const report = await this.requireOpen(reportId);
    const target = this.targets.get(report.targetType);
    if (!target?.hide) throw new AppError(409, 'CONFLICT', 'Loại nội dung này không ẩn được, hãy dùng Hạn chế.');
    // Chiếm báo cáo trước (OPEN -> RESOLVED có điều kiện): moderator thứ hai nhận 409, không lặp tác dụng phụ.
    await this.claim(actorId, report, 'RESOLVED', note);
    try {
      const done = await target.hide(actorId, report.targetId);
      await this.safety.audit(actorId, done.action, done.targetType, report.targetId, { reportId });
    } catch (e) {
      await this.prisma.report.updateMany({ where: { id: report.id, status: 'RESOLVED', resolverId: actorId }, data: { status: 'OPEN', resolverId: null, resolvedAt: null, note: null } });
      throw e;
    }
    return this.finish(actorId, report, 'RESOLVED', 'hide', note);
  }

  /** Hạn chế tác giả của nội dung bị báo cáo (hoặc chính người bị báo cáo với loại USER). */
  async restrictAuthor(actorId: string, reportId: string, input: { feature?: unknown; until?: unknown; durationHours?: unknown }, note?: string): Promise<ReportDto> {
    const report = await this.requireOpen(reportId);
    const data = parse(restrictSchema, { feature: input.feature, until: this.untilFrom(input) });
    const preview = await this.targets.get(report.targetType)?.preview(report.targetId);
    if (!preview?.authorId) throw new AppError(409, 'CONFLICT', 'Không xác định được người cần hạn chế.');
    await this.restrict(actorId, preview.authorId, data.feature, data.until);
    return this.close(actorId, report, 'RESOLVED', 'restrict', note);
  }

  async dismiss(actorId: string, reportId: string, note?: string): Promise<ReportDto> {
    return this.close(actorId, await this.requireOpen(reportId), 'DISMISSED', 'dismiss', note);
  }

  // ---------- nhật ký ----------

  async listAudit(q: { cursor?: string; limit?: number } = {}): Promise<Page<AuditLogDto>> {
    const limit = Math.min(100, Math.max(1, Math.floor(q.limit ?? 30)));
    const cursor = q.cursor ? decodeCursor(q.cursor) : null;
    const rows = await this.prisma.auditLog.findMany({
      where: cursor ? { OR: [{ createdAt: { lt: cursor.createdAt } }, { createdAt: cursor.createdAt, id: { lt: cursor.id } }] } : {},
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const items = rows.slice(0, limit);
    const names = new Map((await this.users.findByIds(items.map((r) => r.actorId))).map((u) => [u.id, u.name]));
    return {
      items: items.map((r) => ({
        id: r.id,
        createdAt: r.createdAt.toISOString(),
        actor: { id: r.actorId, name: names.get(r.actorId) ?? '' },
        action: r.action,
        targetType: r.targetType,
        targetId: r.targetId,
        meta: (r.meta as Record<string, unknown> | null) ?? null,
      })),
      nextCursor: rows.length > limit ? encodeCursor(items[items.length - 1].createdAt, items[items.length - 1].id) : null,
    };
  }

  // ---------- nội bộ ----------

  private async requireReport(id: string): Promise<Report> {
    const r = await this.prisma.report.findUnique({ where: { id } });
    if (!r) throw NOT_FOUND_REPORT();
    return r;
  }

  private async requireOpen(id: string): Promise<Report> {
    const r = await this.requireReport(id);
    if (r.status !== 'OPEN') throw new AppError(409, 'CONFLICT', 'Báo cáo này đã được xử lý.');
    return r;
  }

  private resolution(actorId: string, status: 'RESOLVED' | 'DISMISSED', note?: string) {
    return { status, resolverId: actorId, resolvedAt: this.clock.now(), note: note?.trim().slice(0, REPORT_REASON_MAX) || null };
  }

  private async claim(actorId: string, report: Report, status: 'RESOLVED' | 'DISMISSED', note?: string): Promise<void> {
    const claimed = await this.prisma.report.updateMany({ where: { id: report.id, status: 'OPEN' }, data: this.resolution(actorId, status, note) });
    if (claimed.count === 0) throw new AppError(409, 'CONFLICT', 'Báo cáo này đã được xử lý.');
  }

  private async close(actorId: string, report: Report, status: 'RESOLVED' | 'DISMISSED', action: string, note?: string): Promise<ReportDto> {
    await this.claim(actorId, report, status, note);
    return this.finish(actorId, report, status, action, note);
  }

  /** Sau khi đã chiếm báo cáo: đóng các báo cáo mở khác về cùng nội dung, ghi nhật ký, trả DTO. */
  private async finish(actorId: string, report: Report, status: 'RESOLVED' | 'DISMISSED', action: string, note?: string): Promise<ReportDto> {
    const data = this.resolution(actorId, status, note);
    // Các báo cáo mở khác về cùng nội dung được đóng cùng lúc: người điều hành không phải xử lý lại.
    const others =
      status === 'RESOLVED'
        ? await this.prisma.report.updateMany({ where: { targetType: report.targetType, targetId: report.targetId, status: 'OPEN' }, data })
        : { count: 0 };
    await this.safety.audit(actorId, 'report.resolve', 'Report', report.id, { action, status, alsoResolved: others.count });
    return (await this.toReportDtos([await this.requireReport(report.id)]))[0];
  }

  private async toReportDtos(rows: Report[]): Promise<ReportDto[]> {
    const names = new Map((await this.users.findByIds([...new Set(rows.map((r) => r.reporterId))])).map((u) => [u.id, u.name]));
    return Promise.all(
      rows.map(async (r) => ({
        id: r.id,
        createdAt: r.createdAt.toISOString(),
        targetType: r.targetType as ReportTargetType,
        targetId: r.targetId,
        reason: r.reason,
        status: r.status,
        reporter: { id: r.reporterId, name: names.get(r.reporterId) ?? '' },
        target: (await this.targets.get(r.targetType as ReportTargetType)?.preview(r.targetId)) ?? { summary: HIDDEN_LABEL, authorId: null, authorName: null },
        resolvedAt: r.resolvedAt?.toISOString() ?? null,
        note: r.note,
      })),
    );
  }

  private registerBuiltInTargets(): void {
    this.registerTarget('POST', {
      canSee: async (_u, id) => {
        const p = await this.feed.getPostBrief(id);
        return !!p && !p.hidden;
      },
      preview: async (id) => {
        const p = await this.feed.getPostBrief(id);
        return p && { summary: p.hidden ? HIDDEN_LABEL : excerpt(p.body), authorId: p.authorId, authorName: p.authorName };
      },
      hide: async (actorId, id) => {
        await this.feed.hidePost(actorId, id);
        return { action: 'post.hide', targetType: 'Post' };
      },
    });
    this.registerTarget('COMMENT', {
      canSee: async (_u, id) => {
        const c = await this.feed.getCommentBrief(id);
        return !!c && !c.hidden;
      },
      preview: async (id) => {
        const c = await this.feed.getCommentBrief(id);
        return c && { summary: c.hidden ? HIDDEN_LABEL : excerpt(c.body), authorId: c.authorId, authorName: c.authorName };
      },
      hide: async (actorId, id) => {
        await this.feed.hideComment(actorId, id);
        return { action: 'comment.hide', targetType: 'Comment' };
      },
    });
    this.registerTarget('MESSAGE', {
      // Người báo cáo phải đọc được hội thoại chứa tin đó; ngoài ra coi như không thấy.
      canSee: async (userId, id) => {
        const m = await this.chat.getMessageBrief(id);
        return !!m && !m.hidden && (await this.chat.canReadConversation(userId, m.conversationId));
      },
      preview: async (id) => {
        const m = await this.chat.getMessageBrief(id);
        if (!m) return null;
        const text = m.body || (m.attachmentCount > 0 ? '[Tệp đính kèm]' : '');
        return { summary: m.hidden ? `${HIDDEN_LABEL}` : excerpt(text), authorId: m.senderId, authorName: m.senderName };
      },
      hide: async (_actorId, id) => {
        await this.chat.hideMessage(id);
        return { action: 'message.hide', targetType: 'Message' };
      },
    });
    this.registerTarget('USER', {
      // Báo cáo người dùng không phụ thuộc quyền xem hồ sơ hay việc đã chặn: người quấy rối thường đặt hồ sơ riêng tư,
      // và người bị quấy rối thường chặn trước rồi mới báo. Chỉ cần tài khoản tồn tại (tự báo cáo bị chặn ở report()).
      canSee: async (_userId, id) => !!(await this.users.findById(id)),
      preview: async (id) => {
        const u = await this.users.findById(id);
        return u && { summary: u.name, authorId: u.id, authorName: u.name };
      },
    });
    this.registerTarget('DOCUMENT', {
      canSee: (userId, id) => this.documents.canReadDocument(userId, id),
      preview: async (id) => {
        const d = await this.documents.getDocumentBrief(id);
        return d && { summary: d.removed ? HIDDEN_LABEL : d.title, authorId: d.uploaderId, authorName: d.uploaderName };
      },
      hide: async (actorId, id) => {
        const d = await this.documents.getDocumentBrief(id);
        if (d && !d.removed) await this.documents.removeDocument(actorId, id);
        return { action: 'document.remove', targetType: 'Document' };
      },
    });
  }
}
