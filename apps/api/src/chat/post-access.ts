/** Cổng quyền xem ảnh bài đăng. FeedService (module feed) là bản cài đặt, tự đăng ký vào AttachmentsService. */
export interface PostAccess {
  /** true nếu bài tồn tại và chưa bị ẩn (hiddenAt null). */
  isPostVisible(postId: string): Promise<boolean>;
}

/** Cổng quyền xem ảnh tin bán hàng. MarketService là bản cài đặt, tự đăng ký vào AttachmentsService. */
export interface ListingAccess {
  /** true nếu tin tồn tại và chưa bị ẩn (hiddenAt null). */
  isListingVisible(listingId: string): Promise<boolean>;
}
