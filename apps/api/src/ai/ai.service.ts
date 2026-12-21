import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { Queue } from 'bullmq';
import { DOCUMENT_EVENTS, isStaff, type DocumentEvent } from '@utt/shared';
import { ClassesService } from '../classes/classes.service';
import { AppError } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';
import { ENV, type Env } from '../config/env';
import { DocumentsService } from '../documents/documents.service';
import { workersEnabled } from '../jobs/jobs.module';
import { UsersService } from '../users/users.service';
import { AI_INGEST_QUEUE } from './ai.tokens';
import { AI_PROVIDER, type AiProvider } from './ai-provider';
import { INGESTABLE_MIMES } from './ingest.processor';

export const NOT_FOUND_ANSWER = 'Chưa tìm thấy trong tài liệu môn học';
const QUESTION_MAX = 500;
const ASK_LIMIT_PER_MINUTE = 20;
const TOP_K = 6;

interface AiSource {
  documentId: string;
  title: string;
  page?: number;
}

interface Hit {
  documentId: string;
  title: string;
  page: number | null;
  text: string;
  similarity: number;
}

@Injectable()
export class AiService implements OnApplicationBootstrap {
  private readonly log = new Logger('Ai');

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly users: UsersService,
    private readonly classes: ClassesService,
    private readonly docs: DocumentsService,
    @Inject(AI_PROVIDER) private readonly provider: AiProvider,
    @Inject(AI_INGEST_QUEUE) private readonly queue: Queue,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Nạp bù tài liệu có sẵn (dữ liệu seed) khi API khởi động. Không chạy khi kiểm thử. */
  onApplicationBootstrap() {
    if (!workersEnabled(this.env)) return;
    this.backfill().catch((e: Error) => this.log.warn(`Nạp bù tài liệu lỗi: ${e.message}`));
  }

  private enqueue(documentId: string) {
    return this.queue.add('ingest', { documentId }, { jobId: `ingest-${documentId}-${Date.now()}`, removeOnComplete: true, removeOnFail: 100 });
  }

  @OnEvent(DOCUMENT_EVENTS.uploaded)
  async onUploaded(e: DocumentEvent) {
    try {
      await this.enqueue(e.documentId);
    } catch (err) {
      this.log.warn(`Không xếp được job nạp tài liệu ${e.documentId}: ${(err as Error).message}`);
    }
  }

  @OnEvent(DOCUMENT_EVENTS.removed)
  async onRemoved(e: DocumentEvent) {
    try {
      await this.prisma.documentChunk.deleteMany({ where: { documentId: e.documentId } });
    } catch (err) {
      this.log.warn(`Không xóa được đoạn của tài liệu ${e.documentId}: ${(err as Error).message}`);
    }
  }

  /** Xếp job nạp cho tài liệu chưa gỡ, đọc được chữ và chưa có đoạn nào. Trả số job đã xếp. */
  async backfill(): Promise<number> {
    const ids = await this.docs.listActiveDocumentIds(INGESTABLE_MIMES);
    if (ids.length === 0) return 0;
    const done = await this.prisma.documentChunk.findMany({ where: { documentId: { in: ids } }, select: { documentId: true }, distinct: ['documentId'] });
    const have = new Set(done.map((r) => r.documentId));
    const todo = ids.filter((id) => !have.has(id));
    for (const id of todo) await this.enqueue(id);
    return todo.length;
  }

  private async rateLimit(userId: string) {
    const key = `ai:ask:${userId}`;
    // SET NX EX rồi INCR: key luôn có TTL, kể cả khi tiến trình chết giữa hai lệnh.
    await this.redis.client.set(key, 0, 'EX', 60, 'NX');
    const n = await this.redis.client.incr(key);
    if (n > ASK_LIMIT_PER_MINUTE) throw new AppError(429, 'RATE_LIMITED', 'Bạn hỏi quá nhiều lần, hãy đợi một phút rồi thử lại.');
  }

  /**
   * Tìm đoạn gần nhất. Điều kiện quyền nằm trong chính câu SQL (trước LIMIT), phản chiếu
   * DocumentsService.canRead: tài liệu COURSE ai cũng đọc; SECTION cần là nhân viên, sinh viên ACTIVE
   * của lớp, hoặc giảng viên của lớp; tài liệu đã gỡ không bao giờ được dùng.
   */
  private async search(userId: string, isStaff: boolean, courseId: string, vector: number[]): Promise<Hit[]> {
    const vec = `[${vector.join(',')}]`;
    const rows = await this.prisma.$queryRaw<{ documentId: string; title: string; page: number | null; text: string; similarity: number }[]>`
      SELECT c."documentId", d."title", c."page", c."text", 1 - (c."embedding" <=> ${vec}::vector) AS "similarity"
      FROM "DocumentChunk" c
      JOIN "Document" d ON d."id" = c."documentId"
      WHERE d."removedAt" IS NULL
        AND d."courseId" = ${courseId}
        AND c."embedding" IS NOT NULL
        AND (
          d."visibility" = 'COURSE'
          OR ${isStaff}::boolean
          OR (d."sectionId" IS NOT NULL AND (
            EXISTS (SELECT 1 FROM "Enrollment" e WHERE e."sectionId" = d."sectionId" AND e."userId" = ${userId} AND e."status" = 'ACTIVE')
            OR EXISTS (SELECT 1 FROM "ClassSection" s WHERE s."id" = d."sectionId" AND s."lecturerId" = ${userId})
          ))
        )
      ORDER BY c."embedding" <=> ${vec}::vector
      LIMIT ${TOP_K}`;
    return rows.map((r) => ({ ...r, similarity: Number(r.similarity) }));
  }

  async ask(userId: string, courseId: string, question: unknown): Promise<{ answer: string; sources: AiSource[] }> {
    const q = typeof question === 'string' ? question.normalize('NFC').trim() : '';
    if (q.length < 1 || q.length > QUESTION_MAX) throw new AppError(422, 'VALIDATION', `Câu hỏi cần từ 1 đến ${QUESTION_MAX} ký tự.`);
    const user = await this.users.findById(userId);
    if (!user || user.status !== 'ACTIVE') throw new AppError(403, 'FORBIDDEN', 'Bạn chưa được phép dùng trợ lý của môn học này.');
    await this.classes.getCourse(courseId); // 404 nếu môn không tồn tại (trang môn mở cho mọi tài khoản đã kích hoạt)
    await this.rateLimit(userId);

    const [vector] = await this.provider.embed([q]);
    const hits = (await this.search(userId, isStaff(user.role), courseId, vector)).filter((h) => h.similarity >= this.env.AI_MIN_SIMILARITY);
    if (hits.length === 0) return { answer: NOT_FOUND_ANSWER, sources: [] };

    const { text, used } = await this.provider.answer(q, hits.map((h) => ({ text: h.text, title: h.title })));
    const usedHits = [...new Set(used)].filter((i) => i >= 0 && i < hits.length).sort((a, b) => a - b).map((i) => hits[i]);
    if (usedHits.length === 0) return { answer: NOT_FOUND_ANSWER, sources: [] };
    // Nguồn chỉ gồm tài liệu có đoạn thực sự được dùng, theo thứ tự độ giống.
    const sources: AiSource[] = [];
    for (const h of usedHits) {
      if (sources.some((s) => s.documentId === h.documentId)) continue;
      sources.push({ documentId: h.documentId, title: h.title, ...(h.page !== null ? { page: h.page } : {}) });
    }
    return { answer: text, sources };
  }
}
