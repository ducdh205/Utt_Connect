import {
  LISTING_CATEGORIES,
  LISTING_CATEGORY_MAX,
  LISTING_DESCRIPTION_MAX,
  LISTING_PHOTOS_MAX,
  LISTING_PRICE_MAX,
  LISTING_TITLE_MAX,
} from '@utt/shared';
import type { Prisma } from '../generated/prisma/client';
import { invalid } from '../utils/errors';
import { OLDEST_FIRST, type PageOptions } from '../utils/pagination';
import { assertClean } from '../utils/text';
import { requireText } from '../utils/validation';
import { notBlockedWith } from './block.model';

export const listingInclude = {
  photos: { orderBy: OLDEST_FIRST, select: { id: true } },
  course: { select: { id: true, code: true, name: true } },
  review: { select: { stars: true, reviewerId: true } },
} satisfies Prisma.ListingInclude;
export type ListingRow = Prisma.ListingGetPayload<{ include: typeof listingInclude }>;

/** Tin một người mở được: chưa ẩn, và người bán không chặn nhau với mình, trừ khi mình là người mua đã được ghi nhận. */
export const visibleListing = (viewerId: string) =>
  ({
    hiddenAt: null,
    OR: [{ seller: notBlockedWith(viewerId) }, { buyerId: viewerId }],
  }) satisfies Prisma.ListingWhereInput;

export interface UpdateListingInput {
  title?: unknown;
  price?: unknown;
  category?: unknown;
  description?: unknown;
}

export interface CreateListingInput extends UpdateListingInput {
  courseId?: unknown;
  photoIds?: unknown;
}

export interface ListListingsInput extends PageOptions {
  category?: string;
  courseId?: string;
  /** Chỉ tin của chính mình (mọi trạng thái). */
  mine?: boolean;
  /** Tìm trong tiêu đề và mô tả, không dấu. */
  q?: string;
}

export function listingTitle(value: unknown): string {
  const title = requireText(value, 'Tiêu đề', LISTING_TITLE_MAX);
  assertClean(title);
  return title;
}

export function listingCategory(value: unknown): string {
  const category = requireText(value, 'Loại hàng', LISTING_CATEGORY_MAX);
  if (!(LISTING_CATEGORIES as readonly string[]).includes(category))
    throw invalid(`Loại hàng phải là một trong: ${LISTING_CATEGORIES.join(', ')}.`);
  return category;
}

export function listingPrice(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > LISTING_PRICE_MAX) {
    throw invalid(`Giá phải là số nguyên từ 0 đến ${LISTING_PRICE_MAX.toLocaleString('vi-VN')} đồng.`);
  }
  return value;
}

/** Mô tả không bắt buộc. */
export function listingDescription(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw invalid('Mô tả không hợp lệ.');
  const description = value.normalize('NFC').trim();
  if (description.length > LISTING_DESCRIPTION_MAX) throw invalid(`Mô tả tối đa ${LISTING_DESCRIPTION_MAX} ký tự.`);
  assertClean(description);
  return description;
}

export function listingPhotoIds(value: unknown): string[] {
  const ids: unknown = value ?? [];
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string' || !id))
    throw invalid('Ảnh đính kèm không hợp lệ.');
  if (new Set(ids).size !== ids.length) throw invalid('Ảnh đính kèm bị lặp.');
  if (ids.length > LISTING_PHOTOS_MAX) throw invalid(`Mỗi tin tối đa ${LISTING_PHOTOS_MAX} ảnh.`);
  return ids;
}
