'use client';

import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  NOTIFY_RULES,
  type GroupNotifyLevel,
  type NotifyCategory,
  type NotifyLevel,
  type NotifySettingsDto,
  type SocialGroupDto,
} from '@utt/shared';
import { isDenied } from '@/components/ui/LoadState';
import { apiFetch, errorMessage } from './api';
import { groupKey } from './groups';
import { notify } from './notice';
import { unsavedText, useSaveOnChange } from './settings';

export type GroupChoice = NotifySettingsDto['groups'][number];

const notifySettingsKey = ['notify-settings'];

export const useNotifySettings = () =>
  useQuery({
    queryKey: notifySettingsKey,
    queryFn: () => apiFetch<NotifySettingsDto>('/me/notification-settings'),
    staleTime: Infinity,
    refetchOnMount: 'always',
  });

/** Lượt tải đang dở có thể mang giá trị cũ về sau nên bỏ trước khi ghi. */
async function put<T>(qc: QueryClient, queryKey: readonly unknown[], change: (old: T) => T) {
  await qc.cancelQueries({ queryKey });
  qc.setQueryData<T>(queryKey, (old) => old && change(old));
}

export function useNotifyLevel(category: NotifyCategory, saved: NotifyLevel) {
  const qc = useQueryClient();
  return useSaveOnChange<NotifyLevel>({
    id: `notify:${category}`,
    label: NOTIFY_RULES[category].label,
    saved,
    save: async (level) => {
      const body = JSON.stringify({ category, level });
      await apiFetch('/me/notification-settings', { method: 'PATCH', body, keepalive: true });
      // Chỉ ghi loại vừa đổi: câu trả lời có mọi loại, về trễ thì mang giá trị cũ của loại khác.
      await put<NotifySettingsDto>(qc, notifySettingsKey, (old) => ({
        ...old,
        levels: { ...old.levels, [category]: level },
      }));
    },
  });
}

/** Mức của một nhóm; đổi ở trang nhóm hay ở Cài đặt thì cả hai nơi cùng đổi. */
export function useGroupNotify({ id, name, level: saved }: GroupChoice) {
  const qc = useQueryClient();
  const [gone, setGone] = useState(false);
  const putGroups = (change: (groups: GroupChoice[]) => GroupChoice[]) =>
    put<NotifySettingsDto>(qc, notifySettingsKey, (old) => ({ ...old, groups: change(old.groups) }));
  const setting = useSaveOnChange<GroupNotifyLevel>({
    id: `group-notify:${id}`,
    label: name,
    saved,
    save: async (level) => {
      try {
        await apiFetch(`/groups/${id}/notify`, { method: 'PATCH', body: JSON.stringify({ level }), keepalive: true });
      } catch (e) {
        if (!isDenied(e)) throw e;
        // Nhóm vừa bị giải tán hoặc mình vừa bị mời ra. Ô này sắp biến mất (trang nhóm bị từ chối là tự tải lại, chờ xong
        // lượt đó) nên báo nổi, và không ném lỗi để ô khỏi báo thêm lần nữa.
        setGone(true);
        await qc.refetchQueries({ queryKey: groupKey(id), type: 'active' }, { cancelRefetch: false });
        await putGroups((groups) => groups.filter((g) => g.id !== id));
        return notify(unsavedText(name, errorMessage(e, 'Hãy thử lại.')));
      }
      await putGroups((groups) => groups.map((g) => (g.id === id ? { ...g, level } : g)));
      await put<SocialGroupDto>(qc, groupKey(id), (old) => ({ ...old, myNotify: level }));
    },
  });
  return { ...setting, done: setting.done && !gone };
}
