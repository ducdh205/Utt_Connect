/** Cổng quyền xem ảnh bài đăng. FeedService (module feed) là bản cài đặt, tự đăng ký vào AttachmentsService. */
export interface PostAccess {
  /** true nếu bài tồn tại và chưa bị ẩn (hiddenAt null). */
  isPostVisible(postId: string): Promise<boolean>;
}
