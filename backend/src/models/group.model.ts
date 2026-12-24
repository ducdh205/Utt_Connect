import {
  attachmentUrl,
  cleanGroupName,
  GROUP_DESCRIPTION_MAX,
  GROUP_MEMBER_STATUSES,
  GROUP_NAME_MAX,
  GROUP_NOTIFY_LEVELS,
  GROUP_RULES_MAX,
  GROUP_VISIBILITIES,
  type SocialGroupRefDto,
} from '@utt/shared';
import { z } from 'zod';
import type { Prisma } from '../generated/prisma/client';
import { trimmedText } from '../utils/validation';
import { IMAGE_INVALID } from './user.model';

const optionalText = (label: string, max: number) =>
  z
    .string({ error: `${label} không hợp lệ.` })
    .transform((s) => s.normalize('NFC').trim())
    .pipe(z.string().max(max, `${label} tối đa ${max} ký tự.`));

export const groupSchema = z.object({
  name: trimmedText(
    {
      invalid: 'Tên nhóm không hợp lệ.',
      empty: 'Tên nhóm không được để trống.',
      tooLong: `Tên nhóm tối đa ${GROUP_NAME_MAX} ký tự.`,
    },
    GROUP_NAME_MAX,
  ).transform(cleanGroupName),
  description: optionalText('Giới thiệu nhóm', GROUP_DESCRIPTION_MAX).optional(),
  rules: optionalText('Nội quy nhóm', GROUP_RULES_MAX).optional(),
  visibility: z.enum(GROUP_VISIBILITIES, { error: 'Kiểu nhóm không hợp lệ.' }),
  approvePosts: z.boolean({ error: 'Cài đặt duyệt bài không hợp lệ.' }).optional(),
});

export const groupUpdateSchema = groupSchema.partial().extend({
  /** id ảnh PNG/JPEG vừa tải lên; null để bỏ ảnh bìa. */
  coverId: z.string({ error: IMAGE_INVALID }).min(1, IMAGE_INVALID).nullable().optional(),
});

const SEEN_INVALID = 'Hãy tải lại trang rồi xem lại bài trước khi duyệt.';
/** Nội dung bài mà người duyệt đang nhìn. */
export const seenPostSchema = z.object(
  { topic: z.string({ error: SEEN_INVALID }), body: z.string({ error: SEEN_INVALID }) },
  { error: SEEN_INVALID },
);

export const memberStatusSchema = z.enum(GROUP_MEMBER_STATUSES, { error: 'Trạng thái thành viên không hợp lệ.' });
export const memberRoleSchema = z.enum(['DEPUTY', 'MEMBER'], { error: 'Vai trò trong nhóm không hợp lệ.' });
const NOTIFY_INVALID = 'Mức thông báo của nhóm không hợp lệ.';
export const groupNotifySchema = z.object(
  { level: z.enum(GROUP_NOTIFY_LEVELS, { error: NOTIFY_INVALID }) },
  { error: NOTIFY_INVALID },
);
export const memberIdSchema = z.object(
  { userId: z.uuid({ error: 'Hãy chọn một người.' }) },
  { error: 'Hãy chọn một người.' },
);

/** Nhóm kèm tư cách của người xem và số thành viên. */
export const groupInclude = (viewerId: string) =>
  ({
    cover: { select: { id: true } },
    members: { where: { userId: viewerId }, take: 1 },
    _count: { select: { members: { where: { status: 'ACTIVE' } } } },
  }) satisfies Prisma.SocialGroupInclude;
export type GroupRow = Prisma.SocialGroupGetPayload<{ include: ReturnType<typeof groupInclude> }>;

export const GROUP_REF = { select: { id: true, name: true, visibility: true } } as const;

export const toGroupRef = (g: SocialGroupRefDto): SocialGroupRefDto => ({
  id: g.id,
  name: g.name,
  visibility: g.visibility,
});

export const coverUrlOf = (g: { cover: { id: string } | null }): string | null =>
  g.cover ? attachmentUrl(g.cover.id) : null;
