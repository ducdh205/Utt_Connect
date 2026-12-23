-- Bản sửa đang chờ duyệt của bài đã lên trong hội nhóm; bài đang đăng giữ nguyên cho tới khi được duyệt.
ALTER TABLE "Post" ADD COLUMN "editTopic" TEXT,
ADD COLUMN "editBody" TEXT;
