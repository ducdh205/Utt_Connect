import { useQuery } from '@tanstack/react-query';
import type { DeadlineDto } from '@utt/shared';
import { apiFetch } from './api';

const loadDeadlines = (path: string) => () => apiFetch<{ items: DeadlineDto[] }>(path).then((r) => r.items);

/** Khóa chung của mọi danh sách hạn nộp: thêm hạn thì làm mới khóa này. */
export const deadlinesKey = ['deadlines'] as const;

/** Hạn nộp và lịch thi của mọi lớp mình học hoặc dạy, từ đầu ngày hôm nay, sớm nhất trước. */
export const useDeadlines = () =>
  useQuery({ queryKey: [...deadlinesKey, 'mine'], queryFn: loadDeadlines('/deadlines') });

/** Hạn nộp của một lớp. */
export const useSectionDeadlines = (id: string) =>
  useQuery({ queryKey: [...deadlinesKey, id], queryFn: loadDeadlines(`/sections/${id}/deadlines`) });
