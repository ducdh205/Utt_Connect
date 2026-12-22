import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DOCUMENT_EVENTS, isStaff, type DocumentEvent } from '@utt/shared';
import type { Queue } from 'bullmq';
import { ENV, type Env } from '../../config/env';
import { PrismaService } from '../../config/prisma.service';
import { AI_INGEST_QUEUE, workersEnabled } from '../../config/queues';
import { RedisService } from '../../config/redis.service';
import { AppError, errorMessage, forbidden, invalid } from '../../utils/errors';
import { ClassesService } from '../classes/classes.service';
import { UsersService } from '../users/users.service';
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

/** Một đoạn tài liệu tìm được, kèm độ giống với câu hỏi. */
interface Hit {
  documentId: string;
  title: string;
  page: number | null;
  text: string;
  similarity: number;
}

/** Trợ lý của môn học: tìm đoạn tài liệu liên quan nhất rồi trả lời dựa trên các đoạn đó. */
@Injectable()
export class AiService implements OnApplicationBootstrap {
  private readonly log = new Logger('Ai');

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly users: UsersService,
    private readonly classes: ClassesService,
    @Inject(AI_PROVIDER) private readonly provider: AiProvider,
    @Inject(AI_INGEST_QUEUE) private readonly queue: Queue,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Nạp bù tài liệu có sẵn (dữ liệu seed) khi API khởi động. Không chạy khi kiểm thử. */
  onApplicationBootstrap() {
    if (!workersEnabled(this.env)) return;
    this.backfill().catch((e: unknown) => this.log.warn(`Nạp bù tài liệu lỗi: ${errorMessage(e)}`));
  }

  private enqueue(documentId: string) {
    return this.queue.add(
      'ingest',
      { documentId },
      { jobId: `ingest-${documentId}-${Date.now()}`, removeOnComplete: true, removeOnFail: 100 },
    );
  }

  @OnEvent(DOCUMENT_EVENTS.uploaded)
  async onUploaded(e: DocumentEvent) {
    try {
      await this.enqueue(e.documentId);
    } catch (err) {
      this.log.warn(`Không xếp được job nạp tài liệu ${e.documentId}: ${errorMessage(err)}`);
    }
  }

  @OnEvent(DOCUMENT_EVENTS.removed)
  async onRemoved(e: DocumentEvent) {
    try {
      await this.prisma.documentChunk.deleteMany({ where: { documentId: e.documentId } });
    } catch (err) {
      this.log.warn(`Không xóa được đoạn của tài liệu ${e.documentId}: ${errorMessage(err)}`);
    }
  }

  /** Xếp job nạp cho tài liệu chưa gỡ, đọc được chữ và chưa có đoạn nào. Trả số job đã xếp. */
  async backfill(): Promise<number> {
    const todo = await this.prisma.document.findMany({
      where: { removedAt: null, mime: { in: INGESTABLE_MIMES }, chunks: { none: {} } },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });
    for (const { id } of todo) await this.enqueue(id);
    return todo.length;
  }

  private async rateLimit(userId: string) {
    const key = `ai:ask:${userId}`;
    // SET NX EX rồi INCR: key luôn có TTL, kể cả khi tiến trình chết giữa hai lệnh.
    await this.redis.client.set(key, 0, 'EX', 60, 'NX');
    const n = await this.redis.client.incr(key);
    if (n > ASK_LIMIT_PER_MINUTE)
      throw new AppError(429, 'RATE_LIMITED', 'Bạn hỏi quá nhiều lần, hãy đợi một phút rồi thử lại.');
  }

  /**
   * Tìm đoạn gần nhất. Điều kiện quyền nằm trong chính câu SQL (trước LIMIT), phản chiếu
   * DocumentsService.canReadDocument: tài liệu COURSE ai cũng đọc; SECTION cần là nhân viên, sinh viên ACTIVE
   * của lớp, hoặc giảng viên của lớp; tài liệu đã gỡ không bao giờ được dùng.
   */
  private async search(userId: string, staff: boolean, courseId: string, vector: number[]): Promise<Hit[]> {
    const vec = `[${vector.join(',')}]`;
    const rows = await this.prisma.$queryRaw<Hit[]>`
      SELECT c."documentId", d."title", c."page", c."text", 1 - (c."embedding" <=> ${vec}::vector) AS "similarity"
      FROM "DocumentChunk" c
      JOIN "Document" d ON d."id" = c."documentId"
      WHERE d."removedAt" IS NULL
        AND d."courseId" = ${courseId}
        AND c."embedding" IS NOT NULL
        AND (
          d."visibility" = 'COURSE'
          OR ${staff}::boolean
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
    if (q.length < 1 || q.length > QUESTION_MAX) throw invalid(`Câu hỏi cần từ 1 đến ${QUESTION_MAX} ký tự.`);
    const user = await this.users.findById(userId);
    if (!user || user.status !== 'ACTIVE') throw forbidden('Bạn chưa được phép dùng trợ lý của môn học này.');
    await this.classes.getCourse(courseId); // 404 nếu môn không tồn tại (trang môn mở cho mọi tài khoản đã kích hoạt)
    await this.rateLimit(userId);

    const [vector] = await this.provider.embed([q]);
    const hits = (await this.search(userId, isStaff(user.role), courseId, vector)).filter(
      (h) => h.similarity >= this.env.AI_MIN_SIMILARITY,
    );
    if (hits.length === 0) return { answer: NOT_FOUND_ANSWER, sources: [] };

    const { text, used } = await this.provider.answer(
      q,
      hits.map((h) => ({ text: h.text, title: h.title })),
    );
    const usedHits = hits.filter((_, i) => used.includes(i));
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
