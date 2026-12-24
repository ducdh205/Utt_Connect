import { COMMUNITY_PRICE_MAX, parseVnd } from '@utt/shared';
import { useId } from 'react';
import { formatVnd } from '@/lib/format';

export const FIELD = 'min-h-11 w-full min-w-0 rounded-lg border border-field bg-surface px-3 text-base';

/** Dòng nhỏ dưới ô: lỗi nếu có, không thì lời giải thích. */
export function FieldHint({ id, error, hint }: { id: string; error?: string; hint?: string }) {
  return (
    <p id={id} className={`text-sm ${error ? 'font-semibold text-bad' : 'text-muted'}`}>
      {error ?? hint}
    </p>
  );
}

/** Một ô có nhãn ở trên, lỗi hoặc lời giải thích ở dưới. `children` nhận thuộc tính nối ô với dòng đó. */
export function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: (aria: { 'aria-invalid': boolean; 'aria-describedby': string }) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-bold">{label}</span>
        {children({ 'aria-invalid': !!error, 'aria-describedby': id })}
      </label>
      <FieldHint id={id} error={error} hint={hint} />
    </div>
  );
}

/** Số tiền điền sẵn trong ô. */
export const amountText = (n: number | null) => n?.toLocaleString('vi-VN') ?? '';

/** Số tiền trong ô: trống là null, không dùng được thì là câu báo lỗi. `min`: 1 khi là giá của bài, 0 khi lọc. */
export function readAmount(text: string, min: 0 | 1): number | null | string {
  if (!text.trim()) return null;
  const n = parseVnd(text);
  if (n === null) return 'Chưa hiểu số tiền này. Ví dụ: 2tr5 hoặc 2.500.000.';
  if (n < min) return 'Số tiền phải lớn hơn 0.';
  return n > COMMUNITY_PRICE_MAX ? `Nhiều nhất là ${formatVnd(COMMUNITY_PRICE_MAX)}.` : n;
}

/** Ô số tiền gõ theo thói quen ("2tr5"), hiện số đã hiểu hoặc lỗi ngay bên dưới. */
export function AmountField({
  label,
  name,
  text,
  min,
  error,
  onChange,
}: {
  label: string;
  name?: string;
  text: string;
  min: 0 | 1;
  error?: string;
  onChange: (v: string) => void;
}) {
  const n = readAmount(text, min);
  return (
    <Field
      label={label}
      error={error ?? (typeof n === 'string' ? n : undefined)}
      hint={typeof n === 'number' ? `= ${amountText(n)} ₫` : undefined}
    >
      {(aria) => (
        <input
          {...aria}
          name={name}
          value={text}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Ví dụ: 2tr5"
          className={FIELD}
        />
      )}
    </Field>
  );
}
