import {
  COMMENT_BODY_MAX,
  EVENT_PLACE_MAX,
  EVENT_TITLE_MAX,
  PAGE_KINDS,
  PAGE_NAME_MAX,
  POST_BODY_MAX,
  POST_IMAGES_MAX,
  REACTION_KINDS,
  TOPICS,
  type CommentDto,
  type EventDto,
  type PostAuthorDto,
  type PostDto,
} from '@utt/shared';
import { z } from 'zod';
import type { Comment, Prisma, User } from '../generated/prisma/client';
import { OLDEST_FIRST, type PageOptions } from '../utils/pagination';
import { trimmedText } from '../utils/validation';
import { avatarUrlOf } from './user.model';

const IMAGE_INVALID = 'Ảnh đính kèm không hợp lệ.';
const START_INVALID = 'Thời gian bắt đầu không hợp lệ.';

export const topicSchema = z.enum(TOPICS, { error: 'Chủ đề không hợp lệ.' });
export const reactionSchema = z.enum(REACTION_KINDS, { error: 'Cảm xúc không hợp lệ.' });

export const postSchema = z.object({
  topic: topicSchema,
  body: z
    .string({ error: 'Nội dung bài viết không hợp lệ.' })
    .trim()
    .min(1, 'Nội dung bài viết không được để trống.')
    .max(POST_BODY_MAX, `Nội dung bài viết tối đa ${POST_BODY_MAX} ký tự.`),
  departmentId: z.string().min(1).nullish(),
  imageIds: z
    .array(z.string().min(1, IMAGE_INVALID), { error: IMAGE_INVALID })
    .max(POST_IMAGES_MAX, `Mỗi bài tối đa ${POST_IMAGES_MAX} ảnh.`)
    .optional(),
});

export const commentSchema = z
  .string({ error: 'Nội dung bình luận không hợp lệ.' })
  .trim()
  .min(1, 'Bình luận không được để trống.')
  .max(COMMENT_BODY_MAX, `Bình luận tối đa ${COMMENT_BODY_MAX} ký tự.`);

export const pageSchema = z.object({
  name: trimmedText(
    {
      invalid: 'Tên trang không hợp lệ.',
      empty: 'Tên trang không được để trống.',
      tooLong: `Tên trang tối đa ${PAGE_NAME_MAX} ký tự.`,
    },
    PAGE_NAME_MAX,
  ),
  kind: z.enum(PAGE_KINDS, { error: 'Loại trang không hợp lệ.' }),
});

const eventText = (label: string, max: number) =>
  trimmedText(
    {
      invalid: `${label} không hợp lệ.`,
      empty: `${label} không được để trống.`,
      tooLong: `${label} tối đa ${max} ký tự.`,
    },
    max,
  );

export const eventSchema = z.object({
  title: eventText('Tên sự kiện', EVENT_TITLE_MAX),
  place: eventText('Địa điểm', EVENT_PLACE_MAX),
  startsAt: z
    .string({ error: START_INVALID })
    .regex(/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/i, 'Thời gian bắt đầu không hợp lệ, cần có múi giờ.')
    .transform((s) => new Date(s))
    .refine((d) => !Number.isNaN(d.getTime()), START_INVALID),
});

export interface CreatePostInput {
  body: unknown;
  topic: unknown;
  departmentId?: string | null;
  pageId?: string | null;
  imageIds?: unknown;
}

export interface ListFeedInput extends PageOptions {
  departmentId?: string;
  topic?: string;
  pageId?: string;
}

export interface NewPostCountInput {
  /** Id bài đang ở đầu danh sách; không có (danh sách trống) thì mọi bài đều là mới. */
  after?: string;
  topic?: string;
}

export const postInclude = (userId: string) =>
  ({
    page: { select: { id: true, name: true, kind: true } },
    group: {
      select: {
        id: true,
        name: true,
        visibility: true,
        approvePosts: true,
        members: { where: { userId, status: 'ACTIVE' }, select: { role: true }, take: 1 },
      },
    },
    images: { orderBy: OLDEST_FIRST, select: { id: true, width: true, height: true } },
    reactions: { where: { userId }, select: { kind: true }, take: 1 },
    _count: { select: { reactions: true } },
  }) satisfies Prisma.PostInclude;
export type PostRow = Prisma.PostGetPayload<{ include: ReturnType<typeof postInclude> }>;

/** Bài có việc cho trưởng, phó nhóm: chờ duyệt lần đầu, hoặc đã lên và có bản sửa đang chờ. */
export const WAITING_POST = {
  hiddenAt: null,
  OR: [{ pendingAt: { not: null } }, { editBody: { not: null } }],
} satisfies Prisma.PostWhereInput;

/** Tác giả bài viết hoặc bình luận; tài khoản không còn thì ghi "Người dùng đã xóa". */
export function toAuthor(users: Map<string, User>, id: string): PostAuthorDto {
  const user = users.get(id);
  if (!user) return { id, name: 'Người dùng đã xóa', role: 'STUDENT', avatarUrl: null };
  return { id, name: user.name, role: user.role, avatarUrl: avatarUrlOf(user) };
}

/** Bài của trang mà người đăng nằm trong `blocked` (chặn nhau với người xem): chỉ ghi tên trang, không lộ người đăng. */
export const toPostAuthor = (
  users: Map<string, User>,
  { page, authorId }: Pick<PostRow, 'page' | 'authorId'>,
  blocked: string[],
): Pick<PostDto, 'author' | 'authorHidden'> =>
  page && blocked.includes(authorId)
    ? { author: { id: page.id, name: page.name, role: 'STUDENT', avatarUrl: null }, authorHidden: true }
    : { author: toAuthor(users, authorId), authorHidden: false };

export const toCommentDto = (c: Comment, users: Map<string, User>): CommentDto => ({
  id: c.id,
  postId: c.postId,
  author: toAuthor(users, c.authorId),
  body: c.body,
  createdAt: c.createdAt.toISOString(),
});

export const eventInclude = (userId: string) =>
  ({
    _count: { select: { attendees: true } },
    attendees: { where: { userId }, select: { id: true }, take: 1 },
  }) satisfies Prisma.EventInclude;
type EventRow = Prisma.EventGetPayload<{ include: ReturnType<typeof eventInclude> }>;

export const toEventDto = (e: EventRow): EventDto => ({
  id: e.id,
  pageId: e.pageId,
  title: e.title,
  place: e.place,
  startsAt: e.startsAt.toISOString(),
  attendeeCount: e._count.attendees,
  attending: e.attendees.length > 0,
});
