import { useQuery } from '@tanstack/react-query';
import type { Page, PersonDto, ProfileDto } from '@utt/shared';
import { apiFetch } from './api';

/** Tìm người theo tên, mã sinh viên hoặc mã lớp; chưa gõ gì thì không tìm. */
export const usePeople = (term: string, enabled = true) =>
  useQuery({
    queryKey: ['search', 'people', term],
    queryFn: () => apiFetch<Page<PersonDto>>(`/search/people?q=${encodeURIComponent(term)}`),
    enabled: enabled && !!term,
  });

export const profileKey = (id: string) => ['profile', id] as const;
export const useProfile = (id: string) =>
  useQuery({
    queryKey: profileKey(id),
    queryFn: () => apiFetch<ProfileDto>(`/users/${encodeURIComponent(id)}`),
  });

/** "Giảng viên · Khoa Công nghệ thông tin"; vai trò quản trị và kiểm duyệt không nêu ở kết quả tìm. */
export const personDetail = (p: PersonDto): string =>
  [{ LECTURER: 'Giảng viên', STUDENT: 'Sinh viên', MODERATOR: null, ADMIN: null }[p.role], p.studentCode, p.department]
    .filter(Boolean)
    .join(' · ');
