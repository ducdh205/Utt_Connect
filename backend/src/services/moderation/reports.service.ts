import { Inject, Injectable } from '@nestjs/common';
import {
  REPORT_REASON_MAX,
  type Page,
  type ReportContextDto,
  type ReportDto,
  type ReportTargetType,
} from '@utt/shared';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import type { Report } from '../../generated/prisma/client';
import { reportSchema, reportStatusSchema, type RestrictInput } from '../../models/moderation.model';
import { conflict, invalid, notFound } from '../../utils/errors';
import { clampLimit, cursorPage, NEWEST_FIRST, olderThanCursor, type PageOptions } from '../../utils/pagination';
import { parseInput } from '../../utils/validation';
import { MessagesService } from '../chat/messages.service';
import { UsersService } from '../users/users.service';
import { ReportTargetsService } from './report-targets.service';
import { RestrictionsService } from './restrictions.service';
import { SafetyService } from './safety.service';

const CONTEXT_BEFORE = 5;
const HIDDEN_LABEL = '[Nội dung đã bị ẩn hoặc gỡ]';
const ALREADY_HANDLED = 'Báo cáo này đã được xử lý.';

type ClosedStatus = 'RESOLVED' | 'DISMISSED';

/** Báo cáo vi phạm: người dùng gửi, người điều hành ẩn nội dung, hạn chế tác giả hoặc bỏ qua. */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly targets: ReportTargetsService,
    private readonly restrictions: RestrictionsService,
    private readonly messages: MessagesService,
    private readonly users: UsersService,
    private readonly safety: SafetyService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Chỉ báo cáo được nội dung mình nhìn thấy; mỗi nội dung một báo cáo đang mở. */
  async report(
    reporterId: string,
    input: { targetType: unknown; targetId: unknown; reason: unknown },
  ): Promise<ReportDto> {
    const { targetType, targetId, reason } = parseInput(reportSchema, input);
    if (targetType === 'USER' && targetId === reporterId) throw invalid('Bạn không thể tự báo cáo mình.');
    const target = this.targets.of(targetType);
    if (!(await target.canSee(reporterId, targetId))) throw notFound('Không tìm thấy nội dung cần báo cáo.');
    if (target.refusesOwn && (await target.preview(targetId))?.authorId === reporterId)
      throw invalid('Bạn không thể báo cáo bài của mình.');

    const lockKey = `report:${reporterId}:${targetType}:${targetId}`;
    const row = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
      const open = await tx.report.count({ where: { reporterId, targetType, targetId, status: 'OPEN' } });
      if (open > 0) throw conflict('Bạn đã báo cáo nội dung này và báo cáo đang chờ xử lý.');
      return tx.report.create({ data: { reporterId, targetType, targetId, reason } });
    });
    const dto = await this.toDto(row);
    // Bài của trang không lộ người đăng đang chặn nhau với mình, nên câu trả lời cho người báo cáo cũng vậy.
    if (dto.target.authorId && (await this.safety.isBlocked(reporterId, dto.target.authorId)))
      return { ...dto, target: { ...dto.target, authorId: null, authorName: null } };
    return dto;
  }

  countOpen(): Promise<number> {
    return this.prisma.report.count({ where: { status: 'OPEN' } });
  }

  async listReports(q: PageOptions & { status?: string } = {}): Promise<Page<ReportDto>> {
    const status = parseInput(reportStatusSchema, q.status ?? 'OPEN');
    const limit = clampLimit(q.limit);
    const rows = await this.prisma.report.findMany({
      where: { status, ...olderThanCursor(q.cursor) },
      orderBy: NEWEST_FIRST,
      take: limit + 1,
    });
    const { items, nextCursor } = cursorPage(rows, limit);
    return { items: await Promise.all(items.map((r) => this.toDto(r))), nextCursor };
  }

  /** Tin bị báo cáo và 5 tin liền trước. Chỉ báo cáo MESSAGE; việc xem được ghi vào nhật ký. */
  async getContext(actorId: string, reportId: string): Promise<ReportContextDto> {
    const { targetType, targetId } = await this.requireReport(reportId);
    if (targetType !== 'MESSAGE') throw conflict('Báo cáo này không phải về tin nhắn.');
    const context = await this.messages.getMessageContext(targetId, CONTEXT_BEFORE);
    await this.safety.audit(actorId, 'report.context_view', 'Report', reportId, { messageId: targetId });
    return context;
  }

  /** Ẩn hoặc gỡ nội dung bị báo cáo rồi đóng báo cáo (và các báo cáo mở khác về cùng nội dung). */
  async hideTarget(actorId: string, reportId: string, note?: string): Promise<ReportDto> {
    const report = await this.requireOpen(reportId);
    if (!this.targets.of(report.targetType).hide) throw conflict('Loại nội dung này không ẩn được, hãy dùng Hạn chế.');
    // Chiếm báo cáo trước (OPEN -> RESOLVED có điều kiện): moderator thứ hai nhận 409, không lặp tác dụng phụ.
    await this.claim(actorId, report, 'RESOLVED', note);
    try {
      await this.hide(actorId, report);
    } catch (e) {
      await this.prisma.report.updateMany({
        where: { id: report.id, status: 'RESOLVED', resolverId: actorId },
        data: { status: 'OPEN', resolverId: null, resolvedAt: null, note: null },
      });
      throw e;
    }
    return this.finish(actorId, report, 'RESOLVED', 'hide', note);
  }

  /**
   * Hạn chế tác giả của nội dung bị báo cáo (hoặc chính người bị báo cáo với loại USER).
   * `hide`: đồng thời ẩn nội dung, để báo cáo đóng lại không bỏ sót nội dung vi phạm còn hiển thị.
   */
  async restrictAuthor(
    actorId: string,
    reportId: string,
    input: RestrictInput & { hide?: unknown },
    note?: string,
  ): Promise<ReportDto> {
    const report = await this.requireOpen(reportId);
    const restriction = this.restrictions.parse(input);
    const target = this.targets.of(report.targetType);
    const preview = await target.preview(report.targetId);
    if (!preview?.authorId) throw conflict('Không xác định được người cần hạn chế.');
    await this.restrictions.restrict(actorId, preview.authorId, restriction);
    const hide = input.hide === true;
    if (hide && target.hide && !preview.hidden) await this.hide(actorId, report);
    await this.claim(actorId, report, 'RESOLVED', note);
    return this.finish(actorId, report, 'RESOLVED', hide ? 'restrict+hide' : 'restrict', note);
  }

  /** Bỏ ẩn nội dung của một báo cáo đã xử lý (ẩn nhầm): nội dung hiện lại, báo cáo chuyển sang Đã bỏ qua. */
  async unhideTarget(actorId: string, reportId: string, note?: string): Promise<ReportDto> {
    const report = await this.requireReport(reportId);
    const { targetType, targetId } = report;
    if (report.status !== 'RESOLVED') throw conflict('Chỉ bỏ ẩn được nội dung của báo cáo đã xử lý.');
    const target = this.targets.of(targetType);
    if (!target.unhide) throw conflict('Loại nội dung này không khôi phục được.');
    if (!(await target.preview(targetId))?.hidden) throw conflict('Nội dung này đang hiển thị.');
    const done = await target.unhide(actorId, targetId);
    await this.safety.audit(actorId, done.action, done.targetType, targetId, { reportId });
    await this.prisma.report.updateMany({
      where: { targetType, targetId, status: 'RESOLVED' },
      data: this.resolution(actorId, 'DISMISSED', note),
    });
    await this.safety.audit(actorId, 'report.resolve', 'Report', reportId, { action: 'unhide', status: 'DISMISSED' });
    return this.toDto(await this.requireReport(reportId));
  }

  async dismiss(actorId: string, reportId: string, note?: string): Promise<ReportDto> {
    const report = await this.requireOpen(reportId);
    await this.claim(actorId, report, 'DISMISSED', note);
    return this.finish(actorId, report, 'DISMISSED', 'dismiss', note);
  }

  // ---------- nội bộ ----------

  private async requireReport(id: string): Promise<Report> {
    const report = await this.prisma.report.findUnique({ where: { id } });
    if (!report) throw notFound('Không tìm thấy báo cáo này.');
    return report;
  }

  private async requireOpen(id: string): Promise<Report> {
    const report = await this.requireReport(id);
    if (report.status !== 'OPEN') throw conflict(ALREADY_HANDLED);
    return report;
  }

  private async hide(actorId: string, { id, targetType, targetId }: Report): Promise<void> {
    const done = await this.targets.of(targetType).hide!(actorId, targetId);
    await this.safety.audit(actorId, done.action, done.targetType, targetId, { reportId: id });
  }

  private resolution(actorId: string, status: ClosedStatus, note?: string) {
    return {
      status,
      resolverId: actorId,
      resolvedAt: this.clock.now(),
      note: note?.trim().slice(0, REPORT_REASON_MAX) || null,
    };
  }

  /** Đóng báo cáo nếu nó còn mở; người khác vừa xử lý xong thì 409. */
  private async claim(actorId: string, report: Report, status: ClosedStatus, note?: string): Promise<void> {
    const claimed = await this.prisma.report.updateMany({
      where: { id: report.id, status: 'OPEN' },
      data: this.resolution(actorId, status, note),
    });
    if (claimed.count === 0) throw conflict(ALREADY_HANDLED);
  }

  /** Sau `claim`: khi đã xử lý nội dung thì đóng luôn các báo cáo mở khác về nó, rồi ghi nhật ký. */
  private async finish(
    actorId: string,
    { id, targetType, targetId }: Report,
    status: ClosedStatus,
    action: string,
    note?: string,
  ): Promise<ReportDto> {
    let alsoResolved = 0;
    if (status === 'RESOLVED') {
      const others = await this.prisma.report.updateMany({
        where: { targetType, targetId, status: 'OPEN' },
        data: this.resolution(actorId, status, note),
      });
      alsoResolved = others.count;
    }
    await this.safety.audit(actorId, 'report.resolve', 'Report', id, { action, status, alsoResolved });
    return this.toDto(await this.requireReport(id));
  }

  private async toDto(r: Report): Promise<ReportDto> {
    const [reporter, target] = await Promise.all([
      this.users.findById(r.reporterId),
      this.targets.of(r.targetType).preview(r.targetId),
    ]);
    return {
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      targetType: r.targetType as ReportTargetType,
      targetId: r.targetId,
      reason: r.reason,
      status: r.status,
      reporter: { id: r.reporterId, name: reporter?.name ?? '' },
      target: target ?? { summary: HIDDEN_LABEL, authorId: null, authorName: null },
      resolvedAt: r.resolvedAt?.toISOString() ?? null,
      note: r.note,
    };
  }
}
