import { type ReportTargetType } from '@utt/shared';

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

export const buttonClass = 'min-h-11 rounded-lg px-4 font-bold disabled:opacity-50';

export const fieldClass = 'min-h-11 rounded-lg border border-line bg-surface px-3 text-base text-ink';
