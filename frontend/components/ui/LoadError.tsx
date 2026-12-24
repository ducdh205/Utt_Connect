import { RotateCw } from 'lucide-react';
import { Button } from './Button';
import { Card } from './Card';

/** Tải hỏng: chấm cam lăn ra khỏi vòng tròn, đang thử lại thì lăn về. */
export function LoadError({
  message,
  onRetry,
  retrying = false,
  compact = false,
}: {
  message: string;
  onRetry: () => void;
  retrying?: boolean;
  /** Một hàng, không hình: dùng ở cuối danh sách (để nút không bị khuất dưới mép màn hình) hoặc bên trong thẻ khác. */
  compact?: boolean;
}) {
  return (
    <Card
      role="alert"
      className={`flex items-center gap-3 ${compact ? 'flex-wrap justify-between p-4' : 'flex-col px-6 pt-8 pb-6 text-center'}`}
    >
      {!compact && <span aria-hidden className={`dot-art ${retrying ? '' : 'dot-out'}`} />}
      <p className={`font-bold text-ink ${compact ? '' : 'text-lg'}`}>{message}</p>
      <Button variant="outline" busy={retrying} busyLabel="Đang thử lại…" onClick={onRetry}>
        <RotateCw size={18} aria-hidden />
        Thử lại
      </Button>
    </Card>
  );
}
