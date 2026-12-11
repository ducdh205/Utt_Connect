-- Hồ sơ kiểu mạng xã hội: giới thiệu, ảnh đại diện, ảnh bìa.
ALTER TABLE "User" ADD COLUMN "bio" TEXT;
ALTER TABLE "User" ADD COLUMN "avatarId" TEXT;
ALTER TABLE "User" ADD COLUMN "coverId" TEXT;

-- Tệp dùng làm ảnh đại diện/bìa: ai đăng nhập cũng xem được.
ALTER TABLE "Attachment" ADD COLUMN "profileUserId" TEXT;
CREATE INDEX "Attachment_profileUserId_idx" ON "Attachment"("profileUserId");
