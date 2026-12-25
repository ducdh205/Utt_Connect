import { useId } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { SaveState } from './SaveState';

export const fieldClass = 'min-h-11 w-full rounded-lg border border-field bg-surface px-3 text-base text-ink';

/** Một ô chọn trong Cài đặt: đủ chỗ thì tên bên trái, ô chọn bên phải. `setting` là kết quả của useSaveOnChange. */
export function SelectSetting<T extends string>({
  label,
  hint,
  options,
  labels,
  value,
  onChange,
  setting,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  options: readonly T[];
  labels: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
  setting: { saving: boolean; done: boolean; error: string | null };
  /** Lời nhắc theo lựa chọn hiện tại. */
  children?: React.ReactNode;
}) {
  const id = useId();
  return (
    <div data-testid="setting" className="flex flex-wrap items-start gap-x-6 gap-y-2">
      <div className={`min-w-0 flex-1 basis-56 ${hint ? '' : 'lg:pt-2.5'}`}>
        <div className="flex flex-wrap items-center gap-x-3">
          {/* Cỡ chữ Rất lớn ở 375px: tên dài thì xuống dòng, không đẩy chỗ của "Đã lưu" thành một dòng trống. */}
          <label htmlFor={id} className="min-w-0 flex-1 basis-28 font-semibold break-words">
            {label}
          </label>
          <SaveState saving={setting.saving} done={setting.done} />
        </div>
        {hint && (
          <p id={`${id}-hint`} className="text-sm text-muted">
            {hint}
          </p>
        )}
      </div>
      <div className="flex min-w-0 flex-1 basis-56 flex-col gap-2">
        <select
          id={id}
          aria-describedby={hint ? `${id}-hint` : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value as T)}
          className={fieldClass}
        >
          {options.map((o) => (
            <option key={o} value={o}>
              {labels[o]}
            </option>
          ))}
        </select>
        {setting.error && <ErrorNote>{setting.error}</ErrorNote>}
        {children}
      </div>
    </div>
  );
}
