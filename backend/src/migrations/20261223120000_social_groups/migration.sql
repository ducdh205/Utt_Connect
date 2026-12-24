-- Hội nhóm do người dùng tự lập. Bài trong nhóm dùng chung bảng "Post".
CREATE TYPE "GroupVisibility" AS ENUM ('PUBLIC', 'PRIVATE', 'SECRET');
CREATE TYPE "GroupRole" AS ENUM ('LEADER', 'DEPUTY', 'MEMBER');
CREATE TYPE "GroupMemberStatus" AS ENUM ('ACTIVE', 'REQUESTED', 'INVITED', 'BANNED');
ALTER TYPE "ReportTargetType" ADD VALUE 'GROUP';

CREATE TABLE "SocialGroup" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "nameSearch" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "rules" TEXT NOT NULL DEFAULT '',
    "visibility" "GroupVisibility" NOT NULL DEFAULT 'PUBLIC',
    "approvePosts" BOOLEAN NOT NULL DEFAULT false,
    "hiddenAt" TIMESTAMP(3),

    CONSTRAINT "SocialGroup_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SocialGroupMember" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "groupId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "GroupRole" NOT NULL DEFAULT 'MEMBER',
    "status" "GroupMemberStatus" NOT NULL DEFAULT 'ACTIVE',
    "joinedAt" TIMESTAMP(3),

    CONSTRAINT "SocialGroupMember_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Post" ADD COLUMN "groupId" TEXT,
ADD COLUMN "pendingAt" TIMESTAMP(3),
ADD COLUMN "pinnedAt" TIMESTAMP(3);

ALTER TABLE "Attachment" ADD COLUMN "coverGroupId" TEXT;

CREATE INDEX "SocialGroup_createdAt_id_idx" ON "SocialGroup"("createdAt", "id");
CREATE UNIQUE INDEX "SocialGroupMember_groupId_userId_key" ON "SocialGroupMember"("groupId", "userId");
CREATE INDEX "SocialGroupMember_userId_status_idx" ON "SocialGroupMember"("userId", "status");
-- Mỗi nhóm nhiều nhất một trưởng nhóm (Prisma chưa mô tả được chỉ mục có điều kiện).
CREATE UNIQUE INDEX "SocialGroupMember_one_leader_idx" ON "SocialGroupMember"("groupId") WHERE "role" = 'LEADER';
CREATE INDEX "Post_groupId_createdAt_id_idx" ON "Post"("groupId", "createdAt", "id");
CREATE UNIQUE INDEX "Attachment_coverGroupId_key" ON "Attachment"("coverGroupId");

ALTER TABLE "SocialGroupMember" ADD CONSTRAINT "SocialGroupMember_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "SocialGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SocialGroupMember" ADD CONSTRAINT "SocialGroupMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Post" ADD CONSTRAINT "Post_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "SocialGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_coverGroupId_fkey" FOREIGN KEY ("coverGroupId") REFERENCES "SocialGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
