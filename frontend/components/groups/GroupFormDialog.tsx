'use client';

import {
  GROUP_DESCRIPTION_MAX,
  GROUP_NAME_MAX,
  GROUP_RULES_MAX,
  GROUP_VISIBILITIES,
  GROUP_VISIBILITY_HINTS,
  GROUP_VISIBILITY_LABELS,
  type GroupVisibility,
  type SocialGroupDto,
} from '@utt/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ComposerDialog } from '@/components/ui/ComposerDialog';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';

const field = 'rounded-lg border border-field bg-surface px-3 py-2 text-base text-ink';

/** Tạo nhóm mới, hoặc sửa nhóm khi có `group`. */
export function GroupFormDialog({
  group,
  onClose,
  onSaved,
}: {
  group?: SocialGroupDto;
  onClose: () => void;
  onSaved: (g: SocialGroupDto) => void;
}) {
  const [initial] = useState({
    name: group?.name ?? '',
    visibility: group?.visibility ?? ('PUBLIC' as GroupVisibility),
    description: group?.description ?? '',
    rules: group?.rules ?? '',
    approvePosts: group?.approvePosts ?? false,
  });
  const [form, setForm] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change }));
  const title = group ? 'Sửa thông tin nhóm' : 'Tạo nhóm';
  // Đang riêng tư hoặc ẩn thì không mở công khai được: bài cũ sẽ lộ.
  const publicLocked = !!group && group.visibility !== 'PUBLIC';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !form.name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await apiFetch<SocialGroupDto>(group ? `/groups/${group.id}` : '/groups', {
        method: group ? 'PATCH' : 'POST',
        body: JSON.stringify(form),
      });
      onClose();
      onSaved(saved);
    } catch (err) {
      setError(errorMessage(err, group ? 'Không lưu được.' : 'Không tạo được nhóm.'));
      setBusy(false);
    }
  }

  return (
    <ComposerDialog
      open
      title={title}
      onClose={onClose}
      dirty={JSON.stringify(form) !== JSON.stringify(initial)}
      discardText="Đóng mà không lưu? Nội dung bạn vừa nhập sẽ mất."
      busy={busy}
      onSubmit={(e) => void submit(e)}
    >
      <label className="flex flex-col gap-1">
        <span className="font-semibold text-ink">Tên nhóm</span>
        <input
          value={form.name}
          onChange={(e) => set({ name: e.target.value })}
          maxLength={GROUP_NAME_MAX}
          required
          placeholder="Ví dụ: Ôn thi Giải tích 1"
          className={`min-h-11 ${field}`}
        />
      </label>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 font-semibold text-ink">Ai vào và xem được nhóm</legend>
        {GROUP_VISIBILITIES.map((v) => {
          const locked = v === 'PUBLIC' && publicLocked;
          return (
            <label
              key={v}
              className={`flex min-h-11 items-start gap-3 rounded-lg border p-3 ${form.visibility === v ? 'border-brand bg-brand-soft' : 'border-line'} ${locked ? 'opacity-60' : ''}`}
            >
              <input
                type="radio"
                name="visibility"
                value={v}
                checked={form.visibility === v}
                disabled={locked}
                onChange={() => set({ visibility: v })}
                className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]"
              />
              <span>
                <span className="block font-semibold text-ink">{GROUP_VISIBILITY_LABELS[v]}</span>
                <span className="block text-sm text-muted">
                  {locked ? 'Không đổi lại được, vì mọi người sẽ đọc được bài cũ.' : GROUP_VISIBILITY_HINTS[v]}
                </span>
              </span>
            </label>
          );
        })}
      </fieldset>
      {(group ? group.visibility === 'PUBLIC' && form.visibility !== 'PUBLIC' : form.visibility !== 'PUBLIC') && (
        <p className="text-sm text-muted">Lưu ý: nhóm riêng tư hoặc ẩn không đổi lại thành công khai được.</p>
      )}
      <label className="flex flex-col gap-1">
        <span className="font-semibold text-ink">Giới thiệu nhóm</span>
        <textarea
          value={form.description}
          onChange={(e) => set({ description: e.target.value })}
          maxLength={GROUP_DESCRIPTION_MAX}
          rows={3}
          placeholder="Nhóm nói về chuyện gì, dành cho ai"
          className={`resize-none ${field}`}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold text-ink">Nội quy nhóm</span>
        <textarea
          value={form.rules}
          onChange={(e) => set({ rules: e.target.value })}
          maxLength={GROUP_RULES_MAX}
          rows={3}
          placeholder="Không bắt buộc"
          className={`resize-none ${field}`}
        />
      </label>
      <label className="flex min-h-11 items-start gap-3">
        <input
          type="checkbox"
          checked={form.approvePosts}
          onChange={(e) => set({ approvePosts: e.target.checked })}
          className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]"
        />
        <span>
          <span className="block font-semibold text-ink">Duyệt bài trước khi đăng</span>
          <span className="block text-sm text-muted">
            Bài mới và bản sửa của thành viên chờ trưởng hoặc phó nhóm duyệt.
          </span>
        </span>
      </label>
      {error && <ErrorNote>{error}</ErrorNote>}
      <Button
        type="submit"
        busy={busy}
        busyLabel={group ? 'Đang lưu…' : 'Đang tạo…'}
        disabled={!form.name.trim()}
        className="w-full shrink-0"
      >
        {group ? 'Lưu' : 'Tạo nhóm'}
      </Button>
    </ComposerDialog>
  );
}
