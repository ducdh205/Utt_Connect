-- Lúc thông báo bài mới của nhóm được đẩy ra màn hình; rỗng là chưa đẩy lần nào.
ALTER TABLE "Notification" ADD COLUMN "pushedAt" TIMESTAMP(3);
