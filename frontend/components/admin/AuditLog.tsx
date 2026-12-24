'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { RESTRICTION_LABELS, type AuditLogDto, type Page } from '@utt/shared';
import { LoadState } from '@/components/ui/LoadState';
import { MoreButton } from '@/components/ui/MoreButton';
import { TextSkeleton } from '@/components/ui/Skeleton';
import { apiFetch } from '@/lib/api';
import { formatRelative } from '@/lib/time';
import { ROLE_LABELS } from '@/lib/labels';
import { AdminCard } from './AdminCard';

const ROLE_OR_KEY = (v: unknown) =>
  typeof v === 'string' && v in ROLE_LABELS ? ROLE_LABELS[v as keyof typeof ROLE_LABELS] : String(v ?? '');

const FEATURE_LABEL = (v: unknown) =>
  typeof v === 'string' && v in RESTRICTION_LABELS
    ? RESTRICTION_LABELS[v as keyof typeof RESTRICTION_LABELS]
    : String(v ?? '');

/** Câu tiếng Việt cho từng hành động trong nhật ký; hành động lạ thì hiện mã gốc. */
function describeAudit(r: AuditLogDto): string {
  const m = r.meta ?? {};
  const map: Record<string, string> = {
    'user.role_change': `Đổi vai trò: ${ROLE_OR_KEY(m.from)} → ${ROLE_OR_KEY(m.to)}`,
    'user.approve': 'Duyệt tài khoản',
    'user.lock': `Khóa tài khoản${m.reason ? ` (${String(m.reason)})` : ''}`,
    'user.unlock': 'Mở khóa tài khoản',
    'user.restrict': `Hạn chế ${FEATURE_LABEL(m.feature)}`,
    'user.unrestrict': `Gỡ hạn chế ${FEATURE_LABEL(m.feature)}`,
    'report.resolve': m.status === 'DISMISSED' ? 'Bỏ qua báo cáo' : 'Xử lý báo cáo',
    'report.context_view': 'Xem ngữ cảnh tin nhắn bị báo cáo',
    'roster.apply': 'Áp dụng danh sách lớp',
    'section.leader': 'Đổi lớp trưởng',
    'group.disband': `Giải tán nhóm ${String(m.name ?? '')}`,
  };
  if (map[r.action]) return map[r.action];
  const [kind, verb] = r.action.split('.');
  const noun: Record<string, string> = {
    post: 'bài viết',
    comment: 'bình luận',
    message: 'tin nhắn',
    listing: 'tin bán',
    document: 'tài liệu',
    question: 'câu hỏi',
    answer: 'câu trả lời',
    study_post: 'bài bạn học',
    classified: 'tin rao vặt',
    community_post: 'bài Cộng đồng',
    course_review: 'kinh nghiệm môn',
    group: 'hội nhóm',
  };
  const verbs: Record<string, string> = { hide: 'Ẩn', unhide: 'Bỏ ẩn', remove: 'Gỡ' };
  return verbs[verb] && noun[kind] ? `${verbs[verb]} ${noun[kind]}` : r.action;
}

export function AuditLog() {
  const q = useInfiniteQuery({
    queryKey: ['admin-audit'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      apiFetch<Page<AuditLogDto>>(`/admin/audit?limit=20${pageParam ? `&cursor=${pageParam}` : ''}`),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const rows = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <AdminCard title="Nhật ký thao tác">
      {!q.isFetchNextPageError && (
        <LoadState compact q={q} label="Đang tải nhật ký…" message="Không tải được nhật ký.">
          <TextSkeleton lines={4} />
        </LoadState>
      )}
      {q.isSuccess && rows.length === 0 && <p className="text-muted">Chưa có thao tác nào.</p>}
      <ul className="flex flex-col">
        {rows.map((r) => (
          <li key={r.id} data-testid="audit-row" className="flex flex-col border-t border-line py-2 first:border-t-0">
            <span className="font-bold break-words">{describeAudit(r)}</span>
            <span className="text-sm text-muted">
              {r.actor.name}, {formatRelative(r.createdAt)}
            </span>
          </li>
        ))}
      </ul>
      <MoreButton q={q} message="Không tải thêm được nhật ký." />
    </AdminCard>
  );
}
