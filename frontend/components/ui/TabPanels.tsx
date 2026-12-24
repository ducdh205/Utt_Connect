'use client';

import { Activity, useState } from 'react';

/**
 * Khung nội dung dưới hàng `Tabs` (idPrefix="tab", panelId="tabpanel"), trượt vào từ phía của tab vừa chọn. Tab đã mở
 * thì ẩn đi chứ không gỡ: chữ đang gõ và việc đang chờ còn nguyên tới khi rời trang. Tab chưa mở thì chưa tải gì.
 */
export function TabPanels<T extends string>({
  tabs,
  value,
  children,
}: {
  tabs: readonly { value: T }[];
  value: T;
  children: (tab: T) => React.ReactNode;
}) {
  const index = tabs.findIndex((t) => t.value === value);
  const [shown, setShown] = useState({ index, from: '', opened: [value] });
  if (shown.index !== index)
    setShown({
      index,
      from: `${16 * Math.sign(index - shown.index)}px`,
      opened: [...new Set([...shown.opened, value])],
    });
  return shown.opened.map((tab) => (
    <Activity key={tab} mode={tab === value ? 'visible' : 'hidden'}>
      <div
        role="tabpanel"
        id={tab === value ? 'tabpanel' : undefined}
        aria-labelledby={`tab-${tab}`}
        className={`flex flex-col gap-4 ${shown.from && 'slide-in'}`}
        style={{ '--from': shown.from } as React.CSSProperties}
      >
        {children(tab)}
      </div>
    </Activity>
  ));
}
