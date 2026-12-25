'use client';

import { FONT_SIZE_LABELS, useFontSize, type FontSize } from '@/lib/font-size';
import { ChoiceCards } from './ChoiceCards';

/** Chọn cỡ chữ của cả ứng dụng trên máy này, kèm dòng chữ mẫu. */
export function FontSizePicker() {
  const [size, setSize] = useFontSize();
  return (
    <ChoiceCards
      title="Cỡ chữ"
      options={(Object.keys(FONT_SIZE_LABELS) as FontSize[]).map((v) => ({ value: v, label: FONT_SIZE_LABELS[v] }))}
      value={size}
      onChange={setSize}
    >
      <p data-testid="font-sample" className="rounded-lg bg-canvas p-3">
        Chữ mẫu: Thứ Năm lớp Cơ sở dữ liệu đổi sang phòng A2-305.
      </p>
    </ChoiceCards>
  );
}
