import { Injectable } from '@nestjs/common';
import { QUESTION_BODY_MAX, type QuestionDto } from '@utt/shared';
import { PrismaService } from '../../config/prisma.service';
import { StorageService } from '../../config/storage.service';
import { questionInclude, titleOf, toQuestionDto } from '../../models/learning.model';
import { forbidden, invalid, notFound } from '../../utils/errors';
import { AttachmentsService } from '../chat/attachments.service';
import { MessagesService } from '../chat/messages.service';
import { ClassesService } from '../classes/classes.service';
import { DocumentsService } from '../documents/documents.service';
import { CourseAccessService } from './course-access.service';
import { QuestionsService } from './questions.service';

/** Đưa nội dung hữu ích từ hội thoại lớp vào trang môn học: tin nhắn thành câu hỏi, tệp thành tài liệu. */
@Injectable()
export class ChatExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly messages: MessagesService,
    private readonly attachments: AttachmentsService,
    private readonly classes: ClassesService,
    private readonly access: CourseAccessService,
    private readonly questions: QuestionsService,
    private readonly documents: DocumentsService,
  ) {}

  /** Tin của chính mình trong hội thoại của một lớp → câu hỏi của môn đó. Tin đã lưu rồi thì trả câu hỏi cũ. */
  async createQuestionFromMessage(userId: string, messageId: string): Promise<QuestionDto> {
    const message = await this.messages.getVisibleMessage(messageId);
    if (!message) throw notFound('Không tìm thấy tin nhắn này.');
    if (message.senderId !== userId) throw forbidden('Bạn chỉ đưa được tin nhắn của chính mình thành câu hỏi.');
    const { sectionId } = message.conversation;
    if (!sectionId) throw invalid('Tin nhắn này không thuộc lớp học phần nào nên không thể lưu thành câu hỏi của môn.');
    const courseId = await this.classes.courseIdOfSection(sectionId);
    if (!courseId) throw invalid('Tin nhắn này không thuộc môn học nào.');

    const existing = await this.prisma.question.findFirst({
      where: { sourceMessageId: messageId, authorId: userId, hiddenAt: null },
      include: questionInclude(await this.access.readableAuthors(userId, courseId)),
    });
    if (existing) return toQuestionDto(existing);
    const body = message.body.trim();
    if (!body) throw invalid('Tin nhắn không có nội dung chữ để lưu thành câu hỏi.');
    return this.questions.askQuestion(
      userId,
      { courseId, title: titleOf(body), body: body.slice(0, QUESTION_BODY_MAX) },
      messageId,
    );
  }

  /** Tệp mình gửi ở hội thoại lớp → tài liệu của lớp (theo đúng luật tải lên). */
  async saveAttachmentAsDocument(
    userId: string,
    attachmentId: string,
  ): Promise<{ id: string; title: string; courseId: string; sectionId: string | null }> {
    const attachment = await this.attachments.findById(attachmentId);
    const message = attachment?.messageId ? await this.messages.getVisibleMessage(attachment.messageId) : null;
    if (!attachment || !message) throw notFound('Không tìm thấy tệp này.');
    if (message.senderId !== userId) throw forbidden('Bạn chỉ lưu được tệp do chính mình gửi.');
    const { sectionId } = message.conversation;
    if (!sectionId) throw invalid('Tệp này không thuộc lớp học phần nào nên không thể lưu vào tài liệu môn.');
    const courseId = await this.classes.courseIdOfSection(sectionId);
    if (!courseId) throw invalid('Tệp này không thuộc môn học nào.');

    const doc = await this.documents.uploadDocument(
      userId,
      { courseId, sectionId, title: attachment.name, visibility: 'SECTION' },
      { buffer: await this.storage.read(attachment.storageKey), originalname: attachment.name },
    );
    return { id: doc.id, title: doc.title, courseId: doc.courseId, sectionId: doc.sectionId };
  }
}
