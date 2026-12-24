import {
  attachmentUrl,
  COMMUNITY_BODY_MAX,
  COMMUNITY_KIND_LABELS,
  COMMUNITY_KINDS,
  COMMUNITY_PHOTOS_MAX,
  COMMUNITY_PLACE_MAX,
  COMMUNITY_PRICE_MAX,
  COMMUNITY_RULES,
  COMMUNITY_SIDE_LABEL,
  COMMUNITY_SIDES,
  COMMUNITY_TITLE_MAX,
  fieldLabel,
  isRequired,
  PAY_UNITS,
  toSearch,
  type CommunityField,
  type CommunityKind,
  type CommunityPostDto,
  type CommunitySide,
  type PayUnit,
  type PostImageDto,
} from '@utt/shared';
import { z } from 'zod';
import type { Prisma } from '../generated/prisma/client';
import { invalid } from '../utils/errors';
import { OLDEST_FIRST, type PageOptions } from '../utils/pagination';
import { assertClean, escapeLike } from '../utils/text';
import { isBlank, parseInput, parseSearch, requireText } from '../utils/validation';

export const communityInclude = {
  author: { select: { id: true, name: true } },
  course: { select: { id: true, code: true, name: true } },
  photos: { orderBy: OLDEST_FIRST, select: { id: true, width: true, height: true, storageKey: true } },
} satisfies Prisma.CommunityPostInclude;
export type CommunityRow = Prisma.CommunityPostGetPayload<{ include: typeof communityInclude }>;

/** Mọi ô nhập được của một bài, đã kiểm theo mục. */
export interface CommunityFields {
  side: CommunitySide | null;
  title: string | null;
  body: string;
  courseId: string | null;
  price: number | null;
  payUnit: PayUnit | null;
  place: string | null;
  /** Dạng `YYYY-MM-DD`. */
  happenedOn: string | null;
}

export type CommunityPostInput = Partial<Record<keyof CommunityFields | 'kind' | 'photoIds', unknown>>;

export type CommunityFilterInput = Partial<
  Record<'kind' | 'q' | 'side' | 'priceFrom' | 'priceTo' | 'courseId', unknown>
>;
export type CommunityListInput = CommunityFilterInput & PageOptions;

/** `value` phải nằm trong danh sách cho phép. */
function requireOneOf<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  if (!(allowed as readonly unknown[]).includes(value)) throw invalid(`${label} không hợp lệ.`);
  return value as T;
}

export const requireKind = (value: unknown): CommunityKind => requireOneOf(value, COMMUNITY_KINDS, 'Mục');

function requirePrice(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > COMMUNITY_PRICE_MAX)
    throw invalid(`${label} phải là số nguyên từ 1 đến ${COMMUNITY_PRICE_MAX.toLocaleString('vi-VN')} đồng.`);
  return value;
}

/** Ngày có thật, từ năm 2000 tới `today`. */
function requirePastDay(value: unknown, label: string, today: string): string {
  const day = typeof value === 'string' && /^2\d{3}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  if (!day || Number.isNaN(day.getTime()) || dayOf(day) !== value) throw invalid(`${label} không hợp lệ.`);
  if (value > today) throw invalid(`${label} không được ở tương lai.`);
  return value;
}

const COURSE_LABEL = 'Môn học';

/** Chỉ kiểm dạng; môn có thật hay không thì ClassesService.findCourseId trả lời. */
export const parseCourseId = (value: unknown): string | null =>
  isBlank(value) ? null : requireText(value, COURSE_LABEL, 100);

/** Kiểm mọi ô theo COMMUNITY_RULES; sai thì 422 nêu tên ô. `today`: hôm nay theo giờ Việt Nam, dạng `YYYY-MM-DD`. */
export function parseCommunityFields(kind: CommunityKind, input: CommunityPostInput, today: string): CommunityFields {
  const rule = COMMUNITY_RULES[kind];
  /** `label` null: mục này không có ô đó. */
  const read = <T>(
    value: unknown,
    label: string | null,
    required: boolean,
    parse: (value: unknown, label: string) => T,
  ): T | null => {
    if (isBlank(value)) {
      if (required) throw invalid(`${label} không được để trống.`);
      return null;
    }
    if (label === null) throw invalid(`Bài gửi lên có ô không thuộc mục ${COMMUNITY_KIND_LABELS[kind]}.`);
    return parse(value, label);
  };
  const side = read(input.side, rule.sides && COMMUNITY_SIDE_LABEL, !!rule.sides, (value, label) =>
    requireOneOf(value, COMMUNITY_SIDES, label),
  );
  const readField = <T>(value: unknown, field: CommunityField | null, parse: (value: unknown, label: string) => T) =>
    read(value, field && fieldLabel(field, side), isRequired(field, side), parse);

  const title = read(input.title, rule.title ? 'Tiêu đề' : null, rule.title, (value, label) =>
    requireText(value, label, COMMUNITY_TITLE_MAX),
  );
  const place = readField(input.place, rule.place, (value, label) => requireText(value, label, COMMUNITY_PLACE_MAX));
  const happenedOn = readField(input.happenedOn, rule.date, (value, label) => requirePastDay(value, label, today));
  const price = readField(input.price, rule.price, requirePrice);
  const payUnit = read(input.payUnit, rule.payUnit ? 'Đơn vị' : null, rule.payUnit && price !== null, (value, label) =>
    requireOneOf(value, PAY_UNITS, label),
  );
  if (payUnit && price === null) throw invalid('Đã chọn đơn vị thì phải ghi số tiền.');
  const courseId = read(input.courseId, rule.course ? COURSE_LABEL : null, false, parseCourseId);
  const body = requireText(input.body, 'Nội dung', COMMUNITY_BODY_MAX);
  assertClean(title, place, body);
  return { side, title, body, courseId, price, payUnit, place, happenedOn };
}

/** Giá trên thanh địa chỉ. Khác giá của bài: là chuỗi, và nhận cả 0. */
function requirePriceBound(value: unknown, label: string): number {
  const price = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
  if (!(price <= COMMUNITY_PRICE_MAX))
    throw invalid(`${label} phải là số nguyên từ 0 đến ${COMMUNITY_PRICE_MAX.toLocaleString('vi-VN')} đồng.`);
  return price;
}

const cannotFilter = (kind: CommunityKind, label: string) =>
  invalid(`Mục ${COMMUNITY_KIND_LABELS[kind]} không lọc được theo ${label.toLowerCase()}.`);

/** Mục phải là mục có môn học. */
export function requireCourseKind(value: unknown): CommunityKind {
  const kind = requireKind(value);
  if (!COMMUNITY_RULES[kind].course) throw cannotFilter(kind, COURSE_LABEL);
  return kind;
}

/** Điều kiện tìm và lọc. Tham số để trống thì bỏ qua; lọc theo ô mà mục không có thì 422. */
export function parseCommunityFilter(input: CommunityFilterInput): Prisma.CommunityPostWhereInput {
  const kind = requireKind(input.kind);
  const rule = COMMUNITY_RULES[kind];
  const read = <T>(value: unknown, label: string, allowed: boolean, parse: (value: unknown, label: string) => T) => {
    if (isBlank(value)) return undefined;
    if (!allowed) throw cannotFilter(kind, label);
    return parse(value, label);
  };
  const side = read(input.side, COMMUNITY_SIDE_LABEL, !!rule.sides, (value, label) =>
    requireOneOf(value, COMMUNITY_SIDES, label),
  );
  const courseId = read(input.courseId, COURSE_LABEL, rule.course, parseCourseId);
  // Giá kèm đơn vị (giờ, ca, tháng) thì không so với nhau được.
  const priced = !!rule.price && !rule.payUnit;
  const gte = read(input.priceFrom, 'Giá từ', priced, requirePriceBound);
  const lte = read(input.priceTo, 'Giá đến', priced, requirePriceBound);
  if (gte !== undefined && lte !== undefined && gte > lte) throw invalid('Giá từ không được lớn hơn giá đến.');
  const needle = parseSearch(input.q);
  return {
    kind,
    side,
    courseId,
    price: { gte, lte },
    search: { contains: escapeLike(needle) },
  };
}

const PHOTOS_INVALID = 'Ảnh đính kèm không hợp lệ.';
const photoIdsSchema = z
  .array(z.uuid({ error: PHOTOS_INVALID }), { error: PHOTOS_INVALID })
  .max(COMMUNITY_PHOTOS_MAX, `Mỗi bài tối đa ${COMMUNITY_PHOTOS_MAX} ảnh.`)
  .refine((ids) => new Set(ids).size === ids.length, 'Ảnh đính kèm bị lặp.');

/** Chỉ kiểm dạng; ảnh có dùng được hay không thì AttachmentsService trả lời. */
export const parsePhotoIds = (value: unknown): string[] => parseInput(photoIdsSchema, value ?? []);

export const dayOf = (date: Date): string => date.toISOString().slice(0, 10);

export const fieldsOf = (p: CommunityRow): CommunityFields => ({
  side: p.side,
  title: p.title,
  body: p.body,
  courseId: p.courseId,
  price: p.price,
  payUnit: p.payUnit,
  place: p.place,
  happenedOn: p.happenedOn && dayOf(p.happenedOn),
});

/** Các cột của bài, kèm chữ dùng để tìm không dấu. */
export const toColumns = (fields: CommunityFields) => ({
  ...fields,
  happenedOn: fields.happenedOn && new Date(fields.happenedOn),
  search: toSearch([fields.title, fields.place, fields.body].filter(Boolean).join(' ')),
});

export const toPhotoDtos = (p: Pick<CommunityRow, 'photos'>): PostImageDto[] =>
  p.photos.map(({ id, width, height }) => ({ id, url: attachmentUrl(id), width, height }));

export const toCommunityPostDto = (
  p: CommunityRow,
  viewer: { id: string; isStaff: boolean },
  saved: boolean,
): CommunityPostDto => {
  const { courseId: _, ...fields } = fieldsOf(p);
  const mine = p.authorId === viewer.id;
  return {
    id: p.id,
    kind: p.kind,
    ...fields,
    course: p.course,
    photos: toPhotoDtos(p),
    author: p.author,
    createdAt: p.createdAt.toISOString(),
    editedAt: p.editedAt?.toISOString() ?? null,
    doneAt: p.doneAt?.toISOString() ?? null,
    mine,
    saved,
    canRemove: mine || viewer.isStaff,
  };
};
