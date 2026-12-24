import type { AnswerDto, CourseReviewDto, QuestionDto } from '@utt/shared';
import type { Prisma } from '../generated/prisma/client';
import { invalid } from '../utils/errors';

const AUTHOR = { select: { id: true, name: true } } as const;

/** Tác giả, số câu trả lời và câu được chọn; chỉ tính câu trả lời của `authors` (`CourseAccessService.readableAuthors`). */
export const questionInclude = (authors: Prisma.UserWhereInput) => {
  const readable = { hiddenAt: null, author: authors };
  return {
    author: AUTHOR,
    _count: { select: { answers: { where: readable } } },
    answers: { where: { ...readable, acceptedBy: { isNot: null } }, select: { id: true }, take: 1 },
  } satisfies Prisma.QuestionInclude;
};
export const answerInclude = { author: AUTHOR } satisfies Prisma.AnswerInclude;
export const reviewInclude = { user: AUTHOR } satisfies Prisma.CourseReviewInclude;

type QuestionRow = Prisma.QuestionGetPayload<{ include: ReturnType<typeof questionInclude> }>;
type AnswerRow = Prisma.AnswerGetPayload<{ include: typeof answerInclude }>;
type ReviewRow = Prisma.CourseReviewGetPayload<{ include: typeof reviewInclude }>;

/** Văn bản bắt buộc của trường `field` (viết thường, ví dụ "nội dung câu hỏi"). */
export function learningText(value: unknown, field: string, max: number): string {
  const text = typeof value === 'string' ? value.normalize('NFC').trim() : '';
  if (!text) throw invalid(`Hãy nhập ${field}.`);
  if (text.length > max) throw invalid(`${field[0].toUpperCase()}${field.slice(1)} tối đa ${max} ký tự.`);
  return text;
}

/** Tiêu đề câu hỏi lấy từ nội dung tin nhắn: dòng đầu có chữ, cắt tối đa 120 ký tự. */
export function titleOf(body: string): string {
  const line = (body.split('\n').find((l) => l.trim()) ?? body).trim();
  return line.length <= 120 ? line : `${line.slice(0, 119).trimEnd()}…`;
}

export const toQuestionDto = (q: QuestionRow): QuestionDto => ({
  id: q.id,
  courseId: q.courseId,
  title: q.title,
  body: q.body,
  author: q.author,
  createdAt: q.createdAt.toISOString(),
  answerCount: q._count.answers,
  acceptedAnswerId: q.answers[0]?.id ?? null,
  acceptedHidden: q.acceptedAnswerId !== null && q.answers.length === 0,
  sourceMessageId: q.sourceMessageId,
});

export const toAnswerDto = (a: AnswerRow, acceptedAnswerId: string | null): AnswerDto => ({
  id: a.id,
  questionId: a.questionId,
  body: a.body,
  author: a.author,
  createdAt: a.createdAt.toISOString(),
  accepted: a.id === acceptedAnswerId,
});

export const toReviewDto = (r: ReviewRow): CourseReviewDto => ({
  id: r.id,
  courseId: r.courseId,
  body: r.body,
  difficulty: r.difficulty,
  author: r.user,
  createdAt: r.createdAt.toISOString(),
});
