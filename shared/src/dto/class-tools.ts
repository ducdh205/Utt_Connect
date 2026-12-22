export type DeadlineKind = 'SUBMISSION' | 'EXAM';
export const DEADLINE_KINDS: DeadlineKind[] = ['SUBMISSION', 'EXAM'];
export const DEADLINE_KIND_LABELS: Record<DeadlineKind, string> = { SUBMISSION: 'Nộp bài', EXAM: 'Thi' };

export interface DeadlineDto {
  id: string;
  sectionId: string;
  title: string;
  kind: DeadlineKind;
  dueAt: string;
  /** Tên môn và mã lớp, để lịch tổng hợp hiển thị. */
  courseName: string;
  sectionCode: string;
}

export interface GroupDto {
  id: string;
  sectionId: string;
  name: string;
  conversationId: string | null;
  members: { id: string; name: string; studentCode: string | null }[];
}

export interface GroupProposal {
  name: string;
  userIds: string[];
}

export interface PollOptionDto {
  text: string;
  count: number;
}

export interface PollDto {
  id: string;
  conversationId: string;
  messageId: string | null;
  question: string;
  options: PollOptionDto[];
  total: number;
  /** Chỉ số lựa chọn của người đang xem, null nếu chưa bỏ phiếu. */
  myVote: number | null;
  closesAt: string | null;
}
