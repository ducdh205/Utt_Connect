import { type ReportDto, type ReportTargetType } from '@utt/shared';

export const TARGET_LABELS: Record<ReportTargetType, string> = {
  POST: 'Bài viết',
  COMMENT: 'Bình luận',
  MESSAGE: 'Tin nhắn',
  USER: 'Người dùng',
  LISTING: 'Tin rao bán',
  DOCUMENT: 'Tài liệu',
  STUDY_POST: 'Bài bạn học, gia sư',
  CLASSIFIED: 'Tin rao vặt',
  QUESTION: 'Câu hỏi môn học',
  ANSWER: 'Câu trả lời',
  COURSE_REVIEW: 'Kinh nghiệm môn học',
  GROUP: 'Hội nhóm',
};

export const reportsKey = ['mod-reports'] as const;

export const restrictionsKey = ['mod-restrictions'] as const;

/** Các báo cáo cùng khóa này là về cùng một nội dung. */
export const targetKey = (r: ReportDto) => `${r.targetType}:${r.targetId}`;

export const fieldClass = 'min-h-11 rounded-lg border border-field bg-surface px-3 text-base text-ink';
