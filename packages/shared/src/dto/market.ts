export const LISTING_TITLE_MAX = 120;
export const LISTING_CATEGORY_MAX = 40;
/** Giá tối đa (VND), vừa giới hạn số nguyên 32 bit của cơ sở dữ liệu. */
export const LISTING_PRICE_MAX = 2_000_000_000;
export const LISTING_PHOTOS_MAX = 4;
export const LISTING_DESCRIPTION_MAX = 2000;

/** Loại hàng cố định: API chỉ nhận các giá trị này, giao diện lọc theo đúng danh sách. */
export const LISTING_CATEGORIES = ['Giáo trình', 'Đồ điện tử', 'Dụng cụ học tập', 'Quần áo', 'Khác'] as const;

export type ListingStatus = 'OPEN' | 'SOLD';

export interface ListingDto {
  id: string;
  seller: { id: string; name: string; ratingAvg: number | null; ratingCount: number };
  title: string;
  /** Mô tả, tình trạng, nơi giao nhận (có thể rỗng). */
  description: string;
  price: number;
  courseId: string | null;
  course: { id: string; code: string; name: string } | null;
  category: string;
  status: ListingStatus;
  /** Chỉ người bán và người mua thấy; người khác nhận null. */
  buyerId: string | null;
  photos: { id: string; url: string }[];
  createdAt: string;
  /** Người xem là người mua, tin đã bán và chưa đánh giá. */
  canReview: boolean;
  /** Số sao người mua đã đánh giá (chỉ người bán và người mua thấy). */
  reviewStars: number | null;
}

export interface SellerReviewDto {
  listingId: string;
  stars: number;
}
