-- Mức nhận từng loại thông báo. Chỉ có dòng khi người dùng chọn khác mặc định.
CREATE TYPE "NotifyCategory" AS ENUM ('CLASS', 'DEADLINE', 'COMMENT', 'REACTION', 'QA', 'GROUP', 'MESSAGE');
CREATE TYPE "NotifyLevel" AS ENUM ('PUSH', 'APP', 'OFF');

CREATE TABLE "NotifySetting" (
    "userId" TEXT NOT NULL,
    "category" "NotifyCategory" NOT NULL,
    "level" "NotifyLevel" NOT NULL,

    CONSTRAINT "NotifySetting_pkey" PRIMARY KEY ("userId","category")
);

ALTER TABLE "NotifySetting" ADD CONSTRAINT "NotifySetting_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
