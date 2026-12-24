import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

export function ConfirmRemoveDialog({
  open,
  noun,
  confirm,
  onClose,
  onConfirm,
}: {
  open: boolean;
  noun: string;
  confirm: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  return (
    <ConfirmDialog
      danger
      open={open}
      title={`Xóa ${noun}?`}
      confirmLabel="Xóa"
      errorFallback={`Không xóa được ${noun}.`}
      onClose={onClose}
      onConfirm={onConfirm}
    >
      <p>{confirm}</p>
    </ConfirmDialog>
  );
}
