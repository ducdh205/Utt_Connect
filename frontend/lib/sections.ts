import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';

/** Phần thông tin lớp có ở cả danh sách lẫn trang lớp. */
export interface SectionBrief {
  id: string;
  code: string;
  course: { id: string; code: string; name: string };
  lecturer: { id: string; name: string };
  studentCount: number;
}
export interface SectionItem extends SectionBrief {
  isLeader: boolean;
}
export interface SectionMember {
  id: string;
  name: string;
  studentCode: string | null;
  isLeader: boolean;
}
interface SectionDetail extends SectionBrief {
  status: 'ACTIVE' | 'CLOSING' | 'ARCHIVED';
  closingAt: string | null;
  members: SectionMember[];
}

export const sectionsKey = ['sections'] as const;
export const sectionKey = (id: string) => [...sectionsKey, id] as const;

/** Lớp mình học hoặc dạy. */
export const useSections = () =>
  useQuery({
    queryKey: sectionsKey,
    queryFn: () => apiFetch<{ items: SectionItem[] }>('/sections'),
    select: (r) => r.items,
  });

/** Thông tin và thành viên của một lớp. */
export const useSection = (id: string) =>
  useQuery({ queryKey: sectionKey(id), queryFn: () => apiFetch<SectionDetail>(`/sections/${id}`) });

/**
 * Tên, mã, giảng viên của lớp lấy từ danh sách đã tải, để trang lớp có đầu trang ngay khi vừa bấm thẻ. Chỉ dùng để
 * hiện chữ: lớp đang mở, sắp đóng hay đã lưu trữ thì phải chờ `useSection`.
 */
export function useKnownSection(id: string): SectionBrief | undefined {
  return useQueryClient()
    .getQueryData<{ items: SectionItem[] }>(sectionsKey)
    ?.items.find((s) => s.id === id);
}
