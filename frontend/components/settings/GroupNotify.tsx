'use client';

import { GROUP_NOTIFY_LEVELS, GROUP_NOTIFY_LEVEL_LABELS, type NotifyLevel, type NotifySettingsDto } from '@utt/shared';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { useModalDialog } from '@/lib/dialog';
import { useGroupNotify, useNotifyLevel, useNotifySettings, type GroupChoice } from '@/lib/notify-settings';
import { SelectSetting } from './SelectSetting';

/** Ở mức Tắt chỉ còn thông báo đổi vai trò trong nhóm, xem `levelsFor` ở máy chủ. */
const RELATED =
  'Việc liên quan đến bạn: bình luận, cảm xúc ở bài của bạn và việc duyệt bài. Tắt thì không được báo cả những việc này.';

function GroupSelect({ group, label, category }: { group: GroupChoice; label: string; category?: NotifyLevel }) {
  const setting = useGroupNotify(group);
  return (
    <SelectSetting
      label={label}
      options={GROUP_NOTIFY_LEVELS}
      labels={GROUP_NOTIFY_LEVEL_LABELS}
      value={setting.value}
      onChange={setting.change}
      setting={setting}
    >
      {setting.value === 'OFF' && group.isManager && (
        <p className="text-sm text-ink">Bạn sẽ không biết khi có người xin vào hoặc bài chờ duyệt.</p>
      )}
      {setting.value === 'ALL' && category === 'APP' && (
        <p className="text-sm text-ink">
          Bài mới của nhóm sẽ không báo ra màn hình, vì loại Hội nhóm đang là “Chỉ hiện trong ứng dụng”.
        </p>
      )}
    </SelectSetting>
  );
}

/** Mức thông báo của từng nhóm đang tham gia. */
export function GroupNotifyList({ groups, levels }: NotifySettingsDto) {
  const category = useNotifyLevel('GROUP', levels.GROUP).value;
  return (
    <Card as="section" aria-labelledby="notify-groups" className="flex flex-col gap-4 p-4">
      <div>
        <h2 id="notify-groups" className="text-lg font-bold text-brand">
          Theo từng nhóm
        </h2>
        {groups.length === 0 ? (
          <>
            <p className="text-muted">
              Bạn chưa vào hội nhóm nào. Vào nhóm rồi thì ở đây chọn được nhóm nào báo mọi bài mới, nhóm nào tắt.
            </p>
            <Link href="/groups" className="inline-flex min-h-11 items-center font-semibold text-brand underline">
              Xem các hội nhóm
            </Link>
          </>
        ) : (
          <>
            <p className="text-muted">{RELATED}</p>
            {category === 'OFF' && (
              <p className="text-ink">
                Loại Hội nhóm ở trên đang tắt, nên bạn không được báo về bài mới và việc của nhóm.
              </p>
            )}
          </>
        )}
      </div>
      {groups.map((g) => (
        <GroupSelect key={g.id} group={g} label={g.name} category={category} />
      ))}
    </Card>
  );
}

/** Hộp chọn mức của một nhóm, mở từ menu ở trang nhóm. */
export function GroupNotifyDialog({ group, onClose }: { group: GroupChoice; onClose: () => void }) {
  const ref = useModalDialog(true);
  const levels = useNotifySettings().data?.levels;
  return (
    <dialog ref={ref} aria-label="Thông báo của nhóm" onClose={onClose} className="modal">
      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-bold text-brand">Thông báo của nhóm</h2>
        <p className="text-muted">{RELATED}</p>
        <GroupSelect group={group} label="Mức thông báo" category={levels?.GROUP} />
        {levels && <CategoryOff saved={levels.GROUP} onTurnOn={() => ref.current?.querySelector('select')?.focus()} />}
        <Button variant="outline" onClick={() => ref.current?.close()}>
          Xong
        </Button>
      </div>
    </dialog>
  );
}

/** `onTurnOn`: bấm xong nút này biến mất nên phải đưa tiêu điểm đi chỗ khác. */
function CategoryOff({ saved, onTurnOn }: { saved: NotifyLevel; onTurnOn: () => void }) {
  const { value, change, error } = useNotifyLevel('GROUP', saved);
  if (value !== 'OFF') return null;
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-ink">Bạn đang tắt thông báo Hội nhóm, nên không được báo về bài mới và việc của nhóm này.</p>
      {error && <ErrorNote>{error}</ErrorNote>}
      <Button
        variant="outline"
        onClick={() => {
          onTurnOn();
          change('PUSH');
        }}
      >
        Bật lại thông báo Hội nhóm
      </Button>
    </div>
  );
}
