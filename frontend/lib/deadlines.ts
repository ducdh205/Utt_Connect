import { useQuery } from '@tanstack/react-query';
import type { DeadlineDto } from '@utt/shared';
import { apiFetch } from './api';

/** Hạn nộp và lịch thi của mọi lớp mình học hoặc dạy, từ đầu ngày hôm nay, sớm nhất trước. */
export const useDeadlines = () =>
  useQuery({
    queryKey: ['deadlines', 'mine'],
    queryFn: () => apiFetch<{ items: DeadlineDto[] }>('/deadlines').then((r) => r.items),
  });
