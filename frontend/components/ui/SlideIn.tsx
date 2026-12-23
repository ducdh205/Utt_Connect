'use client';

import { useState } from 'react';

/**
 * Bọc nội dung đổi theo tab hoặc trang: `id` đổi thì nội dung mới trượt vào 16px từ phía của mục vừa chọn
 * (theo `index` lớn hơn hay nhỏ hơn mục trước). `fade`: chỉ mờ vào, dùng khi bên trong có phần tử position: fixed.
 */
export function SlideIn({
  id,
  index,
  fade,
  children,
}: {
  id: string;
  index: number;
  fade?: boolean;
  children: React.ReactNode;
}) {
  const [shown, setShown] = useState({ id, index, from: '' });
  if (shown.id !== id) setShown({ id, index, from: `${16 * Math.sign(index - shown.index)}px` });
  // Lần đầu mở trang thì không trượt.
  const motion = !shown.from ? undefined : fade ? 'fade-in' : 'slide-in';
  return (
    <div key={id} className={motion} style={{ '--from': shown.from } as React.CSSProperties}>
      {children}
    </div>
  );
}
