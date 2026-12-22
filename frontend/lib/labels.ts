import { ROLES } from '@utt/shared';

export const ROLE_LABELS: Record<(typeof ROLES)[number], string> = {
  STUDENT: 'Sinh viên',
  LECTURER: 'Giảng viên',
  MODERATOR: 'Điều hành viên',
  ADMIN: 'Quản trị viên',
};
