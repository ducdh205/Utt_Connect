import { ButtonLink } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[30rem] flex-col justify-center px-4">
      <EmptyState
        title="Không có trang này"
        hint="Địa chỉ có thể bị gõ sai, hoặc trang đã được gỡ."
        action={
          <ButtonLink href="/" className="mt-2">
            Về trang chủ
          </ButtonLink>
        }
      />
    </main>
  );
}
