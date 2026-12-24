import type { Page } from '../pagination';

export const QUESTION_TITLE_MAX = 200;
export const QUESTION_BODY_MAX = 5000;
export const ANSWER_BODY_MAX = 5000;
export const REVIEW_BODY_MAX = 2000;

export interface QuestionDto {
  id: string;
  courseId: string;
  title: string;
  body: string;
  author: { id: string; name: string };
  createdAt: string;
  answerCount: number;
  /** Câu trả lời được chọn mà người xem đọc được. */
  acceptedAnswerId: string | null;
  /** Đã có câu được chọn nhưng người xem không đọc được: câu đó đã bị ẩn, hoặc hai người chặn nhau. */
  acceptedHidden: boolean;
  sourceMessageId: string | null;
}

export interface AnswerDto {
  id: string;
  questionId: string;
  body: string;
  author: { id: string; name: string };
  createdAt: string;
  accepted: boolean;
}

export interface QuestionDetailDto extends QuestionDto {
  answers: AnswerDto[];
  /** Người xem chọn được câu trả lời: người hỏi, giảng viên của môn, hoặc quản trị. */
  canAccept: boolean;
}

export interface CourseReviewDto {
  id: string;
  courseId: string;
  body: string;
  difficulty: number;
  author: { id: string; name: string };
  createdAt: string;
}

export interface ReviewStatusDto {
  /** Đã học xong môn (ACTIVE ở một lớp ARCHIVED của môn). */
  completed: boolean;
  mine: CourseReviewDto | null;
}

export type QuestionPage = Page<QuestionDto>;
export type ReviewPage = Page<CourseReviewDto>;
