import type { PageKind } from '../enums';

export interface PageDto {
  id: string;
  name: string;
  kind: PageKind;
  /** Người xem là quản trị của trang (được đăng bài và tạo sự kiện). */
  isAdmin: boolean;
}

export interface PageRefDto {
  id: string;
  name: string;
  kind: PageKind;
}

export interface EventDto {
  id: string;
  pageId: string;
  title: string;
  place: string;
  startsAt: string;
  attendeeCount: number;
  attending: boolean;
}

export interface AttendanceDto {
  attending: boolean;
  attendeeCount: number;
}

export const PAGE_NAME_MAX = 100;
export const EVENT_TITLE_MAX = 150;
export const EVENT_PLACE_MAX = 150;
