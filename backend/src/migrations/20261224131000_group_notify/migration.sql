-- Mức nhận thông báo của từng thành viên với từng hội nhóm. RELATED giống hệt trước khi có lựa chọn này.
CREATE TYPE "GroupNotifyLevel" AS ENUM ('ALL', 'RELATED', 'OFF');
ALTER TABLE "SocialGroupMember" ADD COLUMN "notify" "GroupNotifyLevel" NOT NULL DEFAULT 'RELATED';

-- Mỗi người nhiều nhất một thông báo bài mới chưa đọc cho mỗi nhóm; bài lên thêm thì cộng dồn vào đó
-- (Prisma chưa mô tả được chỉ mục có điều kiện).
CREATE UNIQUE INDEX "Notification_unread_group_post_idx" ON "Notification"("userId", ("payload"->>'groupId'))
WHERE "type" = 'group.post_new' AND "readAt" IS NULL;
