'use client';

import { useMutation, useMutationState, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BlockedUserDto, MyRestrictionDto, ROLES } from '@utt/shared';
import { useEffect, useRef } from 'react';
import { apiFetch, errorMessage } from './api';
import { notify } from './notice';

export type Policy = 'EVERYONE' | 'CLASSMATES' | 'NOBODY';
export const POLICY_LABELS: Record<Policy, string> = {
  EVERYONE: 'Mọi người',
  CLASSMATES: 'Người chung lớp',
  NOBODY: 'Không ai',
};

/** Phần của `GET /me` mà Cài đặt dùng. */
export interface MySettings {
  id: string;
  name: string;
  email: string;
  role: (typeof ROLES)[number];
  studentCode: string | null;
  messagePolicy: Policy;
  profilePolicy: Policy;
  quietFrom: string | null;
  quietTo: string | null;
}
const settingsKey = ['settings'];

/** Mở mục nào cũng lấy bản mới (máy khác có thể vừa đổi), đang mở thì không tự tải lại. */
export const useSettings = () =>
  useQuery({
    queryKey: settingsKey,
    queryFn: () => apiFetch<MySettings>('/me'),
    staleTime: Infinity,
    refetchOnMount: 'always',
  });

export const useRestrictions = () =>
  useQuery({
    queryKey: ['restrictions'],
    queryFn: () => apiFetch<{ items: MyRestrictionDto[] }>('/me/restrictions'),
  });

export const useBlocks = () =>
  useQuery({ queryKey: ['blocks'], queryFn: () => apiFetch<{ items: BlockedUserDto[] }>('/blocks') });

export const unsavedText = (label: string, reason: string) => `Chưa lưu được “${label}”. ${reason}`;

/**
 * Một ô trong Cài đặt, đổi là lưu ngay. `value` là lựa chọn mới nhất, kể cả khi còn đang gửi; hỏng thì trở về `saved`,
 * tức giá trị máy chủ đã nhận gần nhất. Các lượt của một ô gửi lần lượt theo thứ tự bấm, và vẫn gửi tiếp khi người dùng
 * đã rời trang; lúc đó mà hỏng thì báo nổi ở trang vừa tới. Nơi khác gọi với cùng `id` thì thấy cùng `value`.
 */
export function useSaveOnChange<T>({
  id,
  label,
  saved,
  save,
}: {
  id: string;
  /** Tên ô, dùng trong câu báo lỗi. */
  label: string;
  saved: T;
  /** Gửi lên máy chủ rồi ghi giá trị mới vào nơi đọc ra `saved`. */
  save: (value: T) => Promise<unknown>;
}) {
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  const mutationKey = ['save', id];
  const text = (e: unknown) => errorMessage(e, 'Hãy thử lại.');
  const { mutate, isSuccess } = useMutation({
    mutationKey,
    scope: { id: mutationKey.join() },
    // Mất mạng thì báo ngay, mặc định của thư viện là im lặng chờ có mạng.
    networkMode: 'always',
    mutationFn: save,
    onError: (e) => {
      if (!here.current) notify(unsavedText(label, text(e)));
    },
  });
  const last = useMutationState({ filters: { mutationKey }, select: (m) => m.state }).at(-1);
  const saving = last?.status === 'pending';
  return {
    value: saving ? (last.variables as T) : saved,
    change: (value: T) => mutate(value),
    saving,
    /** Lượt vừa bấm ở đây đã xong, không tính lượt của lần mở trước. */
    done: !saving && isSuccess,
    error: last?.status === 'error' ? text(last.error) : null,
  };
}

/** Ô lưu ở `PATCH /me/settings`. Chỉ gửi phần vừa đổi, để máy khác đổi ô khác thì không bị ghi đè. */
export function useMySetting<K extends keyof MySettings>(id: string, label: string, me: MySettings) {
  const qc = useQueryClient();
  return useSaveOnChange<Pick<MySettings, K>>({
    id,
    label,
    saved: me,
    save: async (patch) => {
      // keepalive: đóng thẻ ngay sau khi bấm thì trình duyệt vẫn gửi nốt.
      const body = JSON.stringify(patch);
      await apiFetch('/me/settings', { method: 'PATCH', body, keepalive: true });
      // Lượt tải đang dở có thể mang giá trị cũ về sau.
      await qc.cancelQueries({ queryKey: settingsKey });
      qc.setQueryData<MySettings>(settingsKey, (old) => old && { ...old, ...patch });
    },
  });
}
