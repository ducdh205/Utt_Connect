import {
  COMMUNITY_KINDS,
  COMMUNITY_PRICE_MAX,
  COMMUNITY_RULES,
  COMMUNITY_SIDES,
  type CommunityKind,
  type CommunitySide,
} from '@utt/shared';

/** Máy chủ không nhận chữ tìm dài hơn. */
export const COMMUNITY_SEARCH_MAX = 100;

/** Những gì đang xem ở danh sách Cộng đồng; nằm trọn trong địa chỉ trang. Trống là không lọc. */
export interface CommunityFilter {
  kind: CommunityKind;
  q: string;
  side: CommunitySide | null;
  from: number | null;
  to: number | null;
  course: string;
}

export const noFilter = (kind: CommunityKind): CommunityFilter => ({
  kind,
  q: '',
  side: null,
  from: null,
  to: null,
  course: '',
});

/** Giá kèm đơn vị (giờ, ca, tháng) thì không so với nhau được nên không lọc. */
export const filtersPrice = (kind: CommunityKind) => !!COMMUNITY_RULES[kind].price && !COMMUNITY_RULES[kind].payUnit;

/** Đọc từ địa chỉ trang. Phần hỏng, hoặc mục đó không lọc được, thì bỏ qua: máy chủ sẽ từ chối cả danh sách. */
export function readFilter(params: Pick<URLSearchParams, 'get'>): CommunityFilter {
  const kind = COMMUNITY_KINDS.find((k) => k === params.get('kind')) ?? 'STUDY_BUDDY';
  const rule = COMMUNITY_RULES[kind];
  const price = (name: string) => {
    const text = params.get(name) ?? '';
    return filtersPrice(kind) && /^\d+$/.test(text) && Number(text) <= COMMUNITY_PRICE_MAX ? Number(text) : null;
  };
  const from = price('from');
  const to = price('to');
  const crossed = from !== null && to !== null && from > to;
  const course = params.get('course') ?? '';
  return {
    kind,
    q: (params.get('q') ?? '').trim().slice(0, COMMUNITY_SEARCH_MAX),
    side: (rule.sides && COMMUNITY_SIDES.find((s) => s === params.get('side'))) ?? null,
    from: crossed ? null : from,
    to: crossed ? null : to,
    course: rule.course && course.length <= 100 ? course : '',
  };
}

function query(values: Record<string, string | number | null>): string {
  const filled = Object.entries(values).filter(([, v]) => v !== null && v !== '');
  return new URLSearchParams(filled.map(([k, v]) => [k, String(v)])).toString();
}

export const filterUrl = (f: CommunityFilter): string => `/community?${query({ ...f })}`;

export const isFiltering = (f: CommunityFilter): boolean => filterUrl(f) !== filterUrl(noFilter(f.kind));

/** Lời gọi API của danh sách đang xem. */
export const listPath = ({ kind, q, side, from, to, course }: CommunityFilter): string =>
  `/community/posts?${query({ limit: 20, kind, q, side, priceFrom: from, priceTo: to, courseId: course })}`;

const all = ['community'] as const;
export const communityKeys = {
  all,
  list: (path: string) => [...all, 'list', path] as const,
  one: (id: string) => [...all, 'one', id] as const,
  courses: (kind: CommunityKind) => [...all, 'courses', kind] as const,
};
