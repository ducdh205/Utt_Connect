import type { PostImageDto } from './feed';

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

export const COMMUNITY_KINDS = ['STUDY_BUDDY', 'TUTOR', 'ROOM', 'ROOMMATE', 'LOST_FOUND', 'JOB'] as const;
export type CommunityKind = (typeof COMMUNITY_KINDS)[number];
export const COMMUNITY_KIND_LABELS: Record<CommunityKind, string> = {
  STUDY_BUDDY: 'Bạn học',
  TUTOR: 'Gia sư',
  ROOM: 'Phòng trọ',
  ROOMMATE: 'Ở ghép',
  LOST_FOUND: 'Đồ thất lạc',
  JOB: 'Việc làm',
};

/** Bên đăng: OFFER là bên có (nhận dạy, cho thuê, nhặt được, tuyển người), SEEK là bên cần. */
export const COMMUNITY_SIDES = ['OFFER', 'SEEK'] as const;
export type CommunitySide = (typeof COMMUNITY_SIDES)[number];

export const PAY_UNITS = ['HOUR', 'SHIFT', 'MONTH'] as const;
export type PayUnit = (typeof PAY_UNITS)[number];
export const PAY_UNIT_LABELS: Record<PayUnit, string> = { HOUR: 'mỗi giờ', SHIFT: 'mỗi ca', MONTH: 'mỗi tháng' };

export const COMMUNITY_TITLE_MAX = 120;
export const COMMUNITY_PLACE_MAX = 100;
export const COMMUNITY_PHOTOS_MAX = 4;
/** Số tiền tối đa (VND), vừa giới hạn số nguyên 32 bit của cơ sở dữ liệu. */
export const COMMUNITY_PRICE_MAX = 2_000_000_000;

/** Tên ô chọn bên đăng, dùng trong form và câu lỗi. */
export const COMMUNITY_SIDE_LABEL = 'Bên đăng';

export interface CommunityField {
  label: string;
  /** Nhãn riêng cho bên SEEK, khi ô đó mang nghĩa khác. */
  seekLabel?: string;
  /** `offer`: chỉ bắt buộc với bên OFFER. */
  required: 'always' | 'offer' | 'never';
}

/** Một mục có những ô nào ngoài nội dung và ảnh. `null` hoặc `false` là mục đó không có ô này. */
export interface CommunityRule {
  sides: Record<CommunitySide, string> | null;
  /** Có thì bắt buộc. */
  title: boolean;
  place: CommunityField | null;
  price: CommunityField | null;
  /** Số tiền phải kèm đơn vị (giờ, ca, tháng). */
  payUnit: boolean;
  /** Ngày mất hoặc nhặt được. */
  date: CommunityField | null;
  /** Môn học, không bắt buộc. */
  course: boolean;
}

/** Quy tắc ô nhập của từng mục: máy chủ kiểm dữ liệu và form dựng ô đều đọc bảng này. */
export const COMMUNITY_RULES: Record<CommunityKind, CommunityRule> = {
  STUDY_BUDDY: { sides: null, title: false, place: null, price: null, payUnit: false, date: null, course: true },
  TUTOR: {
    sides: { OFFER: 'Nhận dạy', SEEK: 'Cần gia sư' },
    title: false,
    place: null,
    price: null,
    payUnit: false,
    date: null,
    course: true,
  },
  ROOM: {
    sides: { OFFER: 'Cho thuê', SEEK: 'Cần thuê' },
    title: true,
    place: { label: 'Khu vực', required: 'always' },
    price: { label: 'Giá mỗi tháng', seekLabel: 'Giá tối đa mỗi tháng', required: 'offer' },
    payUnit: false,
    date: null,
    course: false,
  },
  ROOMMATE: {
    sides: { OFFER: 'Có phòng, tìm người', SEEK: 'Tìm chỗ ở' },
    title: true,
    place: { label: 'Khu vực', required: 'always' },
    price: { label: 'Giá mỗi người mỗi tháng', seekLabel: 'Giá tối đa mỗi người mỗi tháng', required: 'offer' },
    payUnit: false,
    date: null,
    course: false,
  },
  LOST_FOUND: {
    sides: { OFFER: 'Nhặt được', SEEK: 'Bị mất' },
    title: true,
    place: { label: 'Nơi nhặt được', seekLabel: 'Nơi mất', required: 'always' },
    price: null,
    payUnit: false,
    date: { label: 'Ngày nhặt được', seekLabel: 'Ngày mất', required: 'always' },
    course: false,
  },
  JOB: {
    sides: { OFFER: 'Tuyển người', SEEK: 'Tìm việc' },
    title: true,
    place: { label: 'Nơi làm', required: 'never' },
    price: { label: 'Lương', required: 'never' },
    payUnit: true,
    date: null,
    course: false,
  },
};

export const isRequired = (field: CommunityField | null, side: CommunitySide | null): boolean =>
  field?.required === 'always' || (field?.required === 'offer' && side === 'OFFER');

export const fieldLabel = (field: CommunityField, side: CommunitySide | null): string =>
  (side === 'SEEK' && field.seekLabel) || field.label;

/** Loại báo cáo của bài thuộc mục này. Mỗi mục chỉ một loại, để một bài không nhận hai loại báo cáo. */
export const communityReportType = (kind: CommunityKind): 'STUDY_POST' | 'CLASSIFIED' =>
  kind === 'STUDY_BUDDY' || kind === 'TUTOR' ? 'STUDY_POST' : 'CLASSIFIED';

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

export interface CommunityPostDto {
  id: string;
  kind: CommunityKind;
  /** Bài cũ có thể thiếu bên đăng, giá, nơi, ngày dù mục đó bắt buộc. */
  side: CommunitySide | null;
  title: string | null;
  body: string;
  course: { id: string; code: string; name: string } | null;
  price: number | null;
  payUnit: PayUnit | null;
  place: string | null;
  /** Dạng `YYYY-MM-DD`. */
  happenedOn: string | null;
  photos: PostImageDto[];
  author: CommunityAuthorDto;
  createdAt: string;
  editedAt: string | null;
  doneAt: string | null;
  mine: boolean;
  saved: boolean;
  /** Người xem là tác giả hoặc kiểm duyệt viên. */
  canRemove: boolean;
}
