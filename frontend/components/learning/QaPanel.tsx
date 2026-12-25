'use client';

import { MessageSquarePlus } from 'lucide-react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import type { QuestionDto, QuestionPage } from '@utt/shared';
import { Activity, useState } from 'react';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { isDenied, LoadState } from '@/components/ui/LoadState';
import { MoreButton } from '@/components/ui/MoreButton';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { apiFetch } from '@/lib/api';
import { formatDate } from '@/lib/time';
import { useModeration } from './useModeration';
import { QuestionDetail, qaKey, useQuestion } from './QuestionDetail';
import { AskDialog } from './AskDialog';

/**
 * Hỏi đáp của môn: mọi người dùng đã đăng nhập đọc, hỏi và trả lời; người hỏi hoặc giảng viên chọn câu trả lời đúng.
 * Câu mở từ thông báo (`openQuestionId`) luôn đứng đầu, vì có thể nó nằm ở trang sau của danh sách.
 */
export function QaPanel({ courseId, openQuestionId }: { courseId: string; openQuestionId?: string }) {
  const qc = useQueryClient();
  const q = useInfiniteQuery({
    queryKey: [...qaKey, 'list', courseId],
    initialPageParam: '',
    queryFn: ({ pageParam }) =>
      apiFetch<QuestionPage>(
        `/courses/${courseId}/questions${pageParam && `?cursor=${encodeURIComponent(pageParam)}`}`,
      ),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const linked = useQuestion(openQuestionId);
  const listed = q.data?.pages.flatMap((p) => p.items).filter((x) => x.id !== openQuestionId);
  const items: QuestionDto[] = [...(linked.data ? [linked.data] : []), ...(listed ?? [])];
  const [openId, setOpenId] = useState<string | null>(openQuestionId ?? null);
  /** Các câu đã mở: đóng lại chỉ ẩn đi, câu trả lời đang gõ còn nguyên. */
  const [opened, setOpened] = useState(new Set([openId]));
  if (!opened.has(openId)) setOpened(new Set([...opened, openId]));
  // Câu đã mở mà vừa rời danh sách (người hỏi chặn mình, câu bị xóa): giữ khung lại vì có thể đang gõ dở câu trả lời.
  const left = [...opened].filter((id) => id && id !== openQuestionId && !items.some((x) => x.id === id)) as string[];
  const cards: { id: string; item?: QuestionDto }[] = [
    ...left.map((id) => ({ id })),
    // Câu mở theo địa chỉ không còn được xem: chỉ còn lời báo và chữ đang gõ trong QuestionDetail.
    ...items.map((x) => ({ id: x.id, item: x.id === openQuestionId && isDenied(linked.error) ? undefined : x })),
  ];
  const [asking, setAsking] = useState(false);
  const mod = useModeration();

  async function remove(id: string) {
    await apiFetch(`/questions/${id}`, { method: 'DELETE' });
    if (openId === id) setOpenId(null);
    setOpened((now) => new Set([...now].filter((x) => x !== id)));
    // Câu vừa xóa không còn để mở theo địa chỉ nữa.
    if (openQuestionId === id) window.history.replaceState(null, '', `/courses/${courseId}?tab=qa`);
    qc.removeQueries({ queryKey: [...qaKey, 'one', id] });
    await qc.invalidateQueries({ queryKey: [...qaKey, 'list'] });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-brand">Hỏi đáp</h2>
        <Button data-testid="ask-open" onClick={() => setAsking(true)}>
          <MessageSquarePlus size={20} aria-hidden />
          Đặt câu hỏi
        </Button>
      </div>
      {openQuestionId && !linked.data && (
        <LoadState q={linked} label="Đang mở câu hỏi…" message="Không tải được câu hỏi.">
          <RowSkeleton rows={1} />
        </LoadState>
      )}
      {!q.isFetchNextPageError && (
        <LoadState q={q} label="Đang tải câu hỏi…" message="Không tải được danh sách câu hỏi.">
          <RowSkeleton rows={3} />
        </LoadState>
      )}
      {q.data && items.length === 0 && (
        <EmptyState title="Chưa có câu hỏi nào." hint="Hãy là người đầu tiên hỏi về môn này." />
      )}
      <ul className="flex flex-col gap-3">
        {cards.map(({ id, item }) => (
          <Card as="li" key={id} data-testid="question-item" className="empty:hidden">
            {item && (
              <div className="flex items-start">
                <button
                  type="button"
                  aria-expanded={openId === item.id}
                  onClick={() => setOpenId(openId === item.id ? null : item.id)}
                  className="flex min-h-11 min-w-0 flex-1 flex-col items-start gap-1 p-4 pr-1 text-left"
                >
                  <span className="max-w-full font-semibold break-words text-ink">{item.title}</span>
                  <span className="max-w-full text-sm text-muted">
                    {item.author.name} · {formatDate(item.createdAt)} · {item.answerCount} trả lời
                    {item.acceptedAnswerId || item.acceptedHidden ? ' · Đã có đáp án' : ''}
                  </span>
                </button>
                <SafetyMenu
                  className="mt-2 mr-2 shrink-0"
                  targetType="QUESTION"
                  targetId={item.id}
                  noun="câu hỏi"
                  report={!mod.mine(item.author.id)}
                  remove={
                    mod.canRemove(item.author.id)
                      ? {
                          confirm: 'Câu hỏi và các câu trả lời của nó sẽ không còn hiển thị với ai.',
                          onConfirm: () => remove(item.id),
                        }
                      : undefined
                  }
                />
              </div>
            )}
            {(!item || opened.has(id)) && (
              <Activity mode={!item || openId === id ? 'visible' : 'hidden'}>
                <QuestionDetail id={id} draftOnly={left.includes(id)} />
              </Activity>
            )}
          </Card>
        ))}
      </ul>
      <MoreButton q={q} message="Không tải thêm được câu hỏi." />
      <AskDialog
        open={asking}
        courseId={courseId}
        onClose={() => setAsking(false)}
        onAsked={(asked) => {
          setOpenId(asked.id);
          void qc.invalidateQueries({ queryKey: qaKey });
        }}
      />
    </div>
  );
}
