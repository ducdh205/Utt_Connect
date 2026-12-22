-- Sửa bài viết, thu hồi tin nhắn, mô tả tin bán.
ALTER TABLE "Post" ADD COLUMN "editedAt" TIMESTAMP(3);
ALTER TABLE "Message" ADD COLUMN "recalledAt" TIMESTAMP(3);
ALTER TABLE "Listing" ADD COLUMN "description" TEXT NOT NULL DEFAULT '';
