import { Inject, Injectable, Logger, type OnModuleDestroy, type OnApplicationBootstrap } from '@nestjs/common';
import type { Job, Worker } from 'bullmq';
import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { PrismaService } from '../common/prisma.service';
import { StorageService } from '../common/storage.service';
import { ENV, type Env } from '../config/env';
import { DocumentsService } from '../documents/documents.service';
import { startWorker, workersEnabled } from '../jobs/jobs.module';
import { AI_PROVIDER, type AiProvider } from './ai-provider';
import { chunk } from './chunker';

export const AI_INGEST_QUEUE_NAME = 'ai-ingest';
export const PDF_MIME = 'application/pdf';
export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
/** Loại tệp đọc được chữ; ảnh, pptx, xlsx bị bỏ qua. */
export const INGESTABLE_MIMES = [PDF_MIME, DOCX_MIME];

export interface PageText {
  page: number | null;
  text: string;
}

async function toBuffer(stream: Readable): Promise<Buffer> {
  const parts: Buffer[] = [];
  for await (const p of stream) parts.push(Buffer.isBuffer(p) ? p : Buffer.from(p));
  return Buffer.concat(parts);
}

/** Hàng đợi `ai-ingest`: tách chữ tài liệu mới, cắt đoạn, tạo embedding và lưu vào DocumentChunk. */
@Injectable()
export class IngestProcessor implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('AiIngest');
  private worker: Worker | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly docs: DocumentsService,
    @Inject(AI_PROVIDER) private readonly provider: AiProvider,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onApplicationBootstrap() {
    if (workersEnabled(this.env)) this.worker = startWorker(AI_INGEST_QUEUE_NAME, this.env, (job) => this.process(job));
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }

  /** Không bao giờ ném lỗi: tệp hỏng chỉ được ghi log, không làm sập worker. */
  async process(job: Pick<Job<{ documentId: string }>, 'data'>): Promise<void> {
    const { documentId } = job.data;
    try {
      const info = await this.docs.getIngestInfo(documentId);
      if (!info || info.removed || !INGESTABLE_MIMES.includes(info.mime)) return;
      const buf = await toBuffer(await this.storage.getStream(info.storageKey));
      const pages = info.mime === PDF_MIME ? await this.extractPdf(buf) : await this.extractDocx(buf);
      await this.indexPages(documentId, pages);
    } catch (e) {
      this.log.warn(`Không nạp được tài liệu ${documentId}: ${(e as Error).message}`);
    }
  }

  /** pdf-parse 1.x (CJS, không cần worker pdf.js ESM); mỗi trang một mục, số trang tính từ 1. Uint8Array thuần để pdf.js nhận ra dữ liệu kể cả trong realm của Jest. */
  private async extractPdf(buf: Buffer): Promise<PageText[]> {
    const pdfParse = (await import('pdf-parse/lib/pdf-parse.js')).default;
    const pages: PageText[] = [];
    await pdfParse(new Uint8Array(buf) as unknown as Buffer, {
      pagerender: async (pageData: { pageIndex: number; getTextContent(): Promise<{ items: { str: string }[] }> }) => {
        const tc = await pageData.getTextContent();
        const text = tc.items.map((i) => i.str).join(' ');
        pages.push({ page: pageData.pageIndex + 1, text });
        return text;
      },
    });
    return pages;
  }

  private async extractDocx(buf: Buffer): Promise<PageText[]> {
    const mammoth = await import('mammoth');
    const r = await mammoth.extractRawText({ buffer: buf });
    return [{ page: null, text: r.value }];
  }

  /** Thay toàn bộ đoạn của tài liệu bằng các đoạn mới (nạp lại không nhân đôi). */
  async indexPages(documentId: string, pages: PageText[]): Promise<void> {
    const parts = pages.flatMap((p) => chunk(p.text).map((text) => ({ page: p.page, text })));
    const vectors = parts.length ? await this.provider.embed(parts.map((p) => p.text)) : [];
    const info = await this.docs.getIngestInfo(documentId);
    if (!info || info.removed) return;
    await this.prisma.$transaction(async (tx) => {
      // Khóa theo tài liệu tới hết giao dịch: hai lần nạp cùng lúc (seed gọi process ngay trong khi worker cũng nhận
      // job document.uploaded) phải chạy lần lượt, nếu không cả hai cùng xóa (chưa thấy gì) rồi cùng chèn → đoạn bị đôi.
      await tx.$queryRaw`SELECT 1 AS "ok" FROM (SELECT pg_advisory_xact_lock(hashtext(${documentId}))) AS "l"`;
      await tx.documentChunk.deleteMany({ where: { documentId } });
      for (let i = 0; i < parts.length; i++) {
        const vec = `[${vectors[i].join(',')}]`;
        await tx.$executeRaw`INSERT INTO "DocumentChunk" ("id", "documentId", "page", "text", "embedding") VALUES (${randomUUID()}, ${documentId}, ${parts[i].page}, ${parts[i].text.replace(/\u0000/g, '')}, ${vec}::vector)`;
      }
    });
  }
}
