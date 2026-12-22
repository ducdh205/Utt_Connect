export const STUDY_KINDS = ['STUDY_BUDDY', 'TUTOR'] as const;
export type StudyKind = (typeof STUDY_KINDS)[number];
export const CLASSIFIED_KINDS = ['ROOM', 'ROOMMATE', 'LOST_FOUND', 'JOB'] as const;
export type ClassifiedKind = (typeof CLASSIFIED_KINDS)[number];

export const STUDY_KIND_LABELS: Record<StudyKind, string> = { STUDY_BUDDY: 'Bạn học', TUTOR: 'Gia sư' };
export const CLASSIFIED_KIND_LABELS: Record<ClassifiedKind, string> = {
  ROOM: 'Phòng trọ',
  ROOMMATE: 'Ở ghép',
  LOST_FOUND: 'Đồ thất lạc',
  JOB: 'Việc làm',
};

export const COMMUNITY_BODY_MAX = 2000;
export const CLASSIFIED_TITLE_MAX = 120;

export const POINT_REASONS = ['DOCUMENT_RATED', 'ANSWER_ACCEPTED', 'SELLER_REVIEWED'] as const;
export type PointReason = (typeof POINT_REASONS)[number];

export type BadgeLevel = 'BRONZE' | 'SILVER' | 'GOLD';
/** Mốc điểm của từng huy hiệu. */
export const BADGE_THRESHOLDS: Record<BadgeLevel, number> = { BRONZE: 20, SILVER: 100, GOLD: 300 };
export const BADGE_LABELS: Record<BadgeLevel, string> = { BRONZE: 'Đồng', SILVER: 'Bạc', GOLD: 'Vàng' };

export interface BadgesDto {
  points: number;
  badges: BadgeLevel[];
}

export interface CommunityAuthorDto {
  id: string;
  name: string;
}

export interface StudyPostDto {
  id: string;
  author: CommunityAuthorDto;
  kind: StudyKind;
  courseId: string | null;
  course: { id: string; code: string; name: string } | null;
  body: string;
  createdAt: string;
  mine: boolean;
}

export interface ClassifiedDto {
  id: string;
  author: CommunityAuthorDto;
  kind: ClassifiedKind;
  title: string;
  body: string;
  createdAt: string;
  mine: boolean;
}
