import type { ClassifiedDto, ClassifiedKind, StudyKind, StudyPostDto } from '@utt/shared';
import type { Classified, Prisma } from '../generated/prisma/client';
import { invalid } from '../utils/errors';
import { type PageOptions } from '../utils/pagination';

export interface StudyPostInput {
  kind?: unknown;
  courseId?: unknown;
  body?: unknown;
}

export interface ClassifiedInput {
  kind?: unknown;
  title?: unknown;
  body?: unknown;
}

export interface BoardListInput extends PageOptions {
  kind?: string;
  courseId?: string;
}

/** `value` phải nằm trong danh sách loại cho phép. */
export function requireKind<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value))
    throw invalid(`${label} không hợp lệ.`);
  return value as T;
}

export const studyInclude = {
  course: { select: { id: true, code: true, name: true } },
} satisfies Prisma.StudyPostInclude;
type StudyRow = Prisma.StudyPostGetPayload<{ include: typeof studyInclude }>;

const authorOf = (id: string, name: string | undefined) => ({ id, name: name ?? 'Người dùng đã xóa' });

export const toStudyPostDto = (p: StudyRow, viewerId: string, authorName?: string): StudyPostDto => ({
  id: p.id,
  author: authorOf(p.authorId, authorName),
  kind: p.kind as StudyKind,
  courseId: p.courseId,
  course: p.course,
  body: p.body,
  createdAt: p.createdAt.toISOString(),
  mine: p.authorId === viewerId,
});

export const toClassifiedDto = (c: Classified, viewerId: string, authorName?: string): ClassifiedDto => ({
  id: c.id,
  author: authorOf(c.authorId, authorName),
  kind: c.kind as ClassifiedKind,
  title: c.title,
  body: c.body,
  createdAt: c.createdAt.toISOString(),
  mine: c.authorId === viewerId,
});
