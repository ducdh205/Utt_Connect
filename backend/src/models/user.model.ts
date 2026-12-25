import { attachmentUrl, BIO_MAX, NOTIFY_CATEGORIES, NOTIFY_LEVELS, ROLES, type ProfileDto } from '@utt/shared';
import { z } from 'zod';
import type { User } from '../generated/prisma/client';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const POLICY_INVALID = 'Giá trị cài đặt không hợp lệ.';
const QUIET_INVALID = 'Giờ yên lặng phải có dạng HH:mm (ví dụ 22:00).';
export const IMAGE_INVALID = 'Ảnh không hợp lệ: chỉ nhận ảnh PNG hoặc JPEG do bạn tải lên và chưa dùng.';

const policy = z.enum(['EVERYONE', 'CLASSMATES', 'NOBODY'], { error: POLICY_INVALID }).optional();
const quietTime = z.string({ error: QUIET_INVALID }).regex(HHMM, QUIET_INVALID).nullable().optional();
const imageId = z.string({ error: IMAGE_INVALID }).min(1, IMAGE_INVALID).nullable().optional();

export const settingsSchema = z.object({
  messagePolicy: policy,
  profilePolicy: policy,
  quietFrom: quietTime,
  quietTo: quietTime,
});
export type UserSettingsInput = z.input<typeof settingsSchema>;

export const notifySettingSchema = z.object(
  {
    category: z.enum(NOTIFY_CATEGORIES, { error: 'Loại thông báo không hợp lệ.' }),
    level: z.enum(NOTIFY_LEVELS, { error: 'Mức thông báo không hợp lệ.' }),
  },
  { error: 'Hãy chọn loại và mức thông báo.' },
);

export const profileSchema = z.object({
  bio: z
    .string({ error: 'Giới thiệu không hợp lệ.' })
    .trim()
    .max(BIO_MAX, `Giới thiệu tối đa ${BIO_MAX} ký tự.`)
    .nullable()
    .optional(),
  avatarId: imageId,
  coverId: imageId,
});

export const roleSchema = z.enum(ROLES, { error: 'Vai trò không hợp lệ.' });

export const demoLoginSchema = z.object({
  email: z.string({ error: 'Hãy nhập email.' }).trim().min(1, 'Hãy nhập email.'),
  passcode: z.string({ error: 'Hãy nhập mã truy cập.' }).min(1, 'Hãy nhập mã truy cập.'),
});

/** Ảnh đại diện của người dùng, null nếu chưa đặt. */
export const avatarUrlOf = (u: { avatarId: string | null }): string | null =>
  u.avatarId ? attachmentUrl(u.avatarId) : null;

/** Thông tin của chính mình (`GET /me`). */
export const toMe = (u: User) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  role: u.role,
  status: u.status,
  studentCode: u.studentCode,
  departmentId: u.departmentId,
  messagePolicy: u.messagePolicy,
  profilePolicy: u.profilePolicy,
  quietFrom: u.quietFrom,
  quietTo: u.quietTo,
  bio: u.bio,
  avatarUrl: avatarUrlOf(u),
});

/** Hồ sơ người khác xem được. */
export const toProfile = (u: User & { department: { id: string; name: string } | null }): ProfileDto => ({
  id: u.id,
  name: u.name,
  role: u.role,
  department: u.department && { id: u.department.id, name: u.department.name },
  bio: u.bio,
  avatarUrl: avatarUrlOf(u),
  coverUrl: u.coverId ? attachmentUrl(u.coverId) : null,
});
