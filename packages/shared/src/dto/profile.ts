import type { Role } from '../enums';

/** Đường dẫn nội dung của một tệp đính kèm (ảnh đại diện, ảnh bìa, ảnh bài viết). */
export const attachmentUrl = (id: string): string => `/api/attachments/${id}/content`;

export const BIO_MAX = 300;

export interface ProfileDto {
  id: string;
  name: string;
  role: Role;
  department: { id: string; name: string } | null;
  bio: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
}

export interface UpdateProfileInput {
  bio?: string | null;
  /** id tệp ảnh PNG/JPEG của chính mình vừa tải lên; null để bỏ ảnh. */
  avatarId?: string | null;
  coverId?: string | null;
}
