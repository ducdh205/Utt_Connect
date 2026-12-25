import type { GroupNotifyLevel } from './groups';

/** Mức nhận thông báo, từ ồn nhất tới im lặng nhất. */
export const NOTIFY_LEVELS = ['PUSH', 'APP', 'OFF'] as const;
export type NotifyLevel = (typeof NOTIFY_LEVELS)[number];
export const NOTIFY_LEVEL_LABELS: Record<NotifyLevel, string> = {
  PUSH: 'Báo ra màn hình',
  APP: 'Chỉ hiện trong ứng dụng',
  OFF: 'Tắt',
};

export const NOTIFY_CATEGORIES = ['CLASS', 'DEADLINE', 'COMMENT', 'REACTION', 'QA', 'GROUP', 'MESSAGE'] as const;
export type NotifyCategory = (typeof NOTIFY_CATEGORIES)[number];

interface NotifyRule {
  label: string;
  hint: string;
  /** Các mức được chọn. */
  levels: readonly NotifyLevel[];
  /** Loại thông báo thuộc mục này; kết thúc bằng dấu chấm là mọi loại bắt đầu như vậy. */
  types: readonly string[];
}

export const NOTIFY_RULES: Record<NotifyCategory, NotifyRule> = {
  CLASS: {
    label: 'Thông báo của lớp',
    hint: 'Tin ở kênh thông báo, lớp sắp đóng, lưu trữ hoặc mở lại.',
    // Tắt hẳn thì có người lỡ việc của lớp, lỡ hạn nộp mà không hiểu vì sao.
    levels: ['PUSH', 'APP'],
    types: ['announcement.new', 'section.'],
  },
  DEADLINE: {
    label: 'Hạn nộp và lịch thi',
    hint: 'Nhắc trước 24 giờ.',
    levels: ['PUSH', 'APP'],
    types: ['deadline.due'],
  },
  COMMENT: {
    label: 'Bình luận',
    hint: 'Có người bình luận bài của bạn.',
    levels: NOTIFY_LEVELS,
    types: ['post.commented'],
  },
  REACTION: {
    label: 'Cảm xúc',
    hint: 'Có người thả cảm xúc bài của bạn.',
    levels: NOTIFY_LEVELS,
    types: ['post.reacted'],
  },
  QA: {
    label: 'Hỏi đáp và kinh nghiệm môn',
    hint: 'Có câu trả lời, câu trả lời được chọn, lời mời chia sẻ kinh nghiệm môn.',
    levels: NOTIFY_LEVELS,
    types: ['question.answered', 'answer.accepted', 'course.review_invite'],
  },
  GROUP: {
    label: 'Hội nhóm',
    hint: 'Lời mời, yêu cầu vào nhóm, bài chờ duyệt, bài được duyệt hoặc bị từ chối, bài mới của những nhóm bạn chọn “Mọi bài mới”.',
    levels: NOTIFY_LEVELS,
    types: ['group.'],
  },
  MESSAGE: {
    label: 'Tin nhắn riêng',
    hint: 'Có người nhắn riêng cho bạn mà bạn chưa đọc.',
    // Mục Tin nhắn đã có số chưa đọc nên không có mức "Chỉ hiện trong ứng dụng".
    levels: ['PUSH', 'OFF'],
    types: ['message.new'],
  },
};

/** Mục của một loại thông báo. null: luôn báo ra màn hình (việc của tài khoản, vai trò trong nhóm, loại chưa xếp). */
export function categoryOf(type: string): NotifyCategory | null {
  if (type === 'group.role') return null;
  const matches = (t: string) => (t.endsWith('.') ? type.startsWith(t) : type === t);
  return NOTIFY_CATEGORIES.find((c) => NOTIFY_RULES[c].types.some(matches)) ?? null;
}

/** Một máy đang đăng nhập (`GET /me/devices`). `id` chỉ để đăng xuất máy đó, không phải mã phiên. */
export interface DeviceDto {
  id: string;
  name: string;
  /** null: đăng nhập từ trước khi ghi thông tin này. */
  createdAt: string | null;
  /** Sai khoảng 10 phút. */
  lastSeenAt: string | null;
  current: boolean;
}

/** `GET /me/notification-settings` */
export interface NotifySettingsDto {
  levels: Record<NotifyCategory, NotifyLevel>;
  /** Hội nhóm đang tham gia, xếp theo tên. */
  groups: { id: string; name: string; level: GroupNotifyLevel; isManager: boolean }[];
}
