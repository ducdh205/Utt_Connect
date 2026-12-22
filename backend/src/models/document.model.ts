import type { DocumentDto } from '@utt/shared';
import type { Prisma, Visibility } from '../generated/prisma/client';
import { invalid } from '../utils/errors';
import { roundStars } from '../utils/stars';

const TITLE_MAX = 200;

export interface UploadDocumentInput {
  courseId: string;
  sectionId?: string | null;
  title: string;
  visibility: Visibility;
}

export function documentTitle(value: string | undefined): string {
  const title = (value ?? '').normalize('NFC').trim();
  if (!title) throw invalid('Hãy nhập tiêu đề tài liệu.');
  if (title.length > TITLE_MAX) throw invalid(`Tiêu đề tối đa ${TITLE_MAX} ký tự.`);
  return title;
}

export function assertVisibility(value: unknown): void {
  if (value !== 'SECTION' && value !== 'COURSE') throw invalid('Phạm vi chia sẻ không hợp lệ.');
}

export const documentInclude = {
  uploader: { select: { id: true, name: true } },
  ratings: { select: { userId: true, stars: true } },
} satisfies Prisma.DocumentInclude;
type DocumentRow = Prisma.DocumentGetPayload<{ include: typeof documentInclude }>;

export function toDocumentDto(
  d: DocumentRow,
  viewerId: string,
  rights: Pick<DocumentDto, 'canRemove' | 'canChangeVisibility'>,
): DocumentDto {
  const total = d.ratings.reduce((sum, r) => sum + r.stars, 0);
  return {
    id: d.id,
    title: d.title,
    mime: d.mime,
    size: d.size,
    visibility: d.visibility,
    sectionId: d.sectionId,
    courseId: d.courseId,
    uploader: d.uploader,
    createdAt: d.createdAt.toISOString(),
    avgStars: d.ratings.length ? roundStars(total / d.ratings.length) : null,
    ratingCount: d.ratings.length,
    myStars: d.ratings.find((r) => r.userId === viewerId)?.stars ?? null,
    ...rights,
  };
}
