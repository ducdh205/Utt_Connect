-- Gộp "StudyPost" và "Classified" thành một bảng "CommunityPost". Hỏng ở bước nào thì cả tệp trở lại như trước.
-- Khóa hai bảng cũ trước: bài đang đăng dở phải ghi xong rồi mới chép, để không mất bài nào.
LOCK TABLE "StudyPost", "Classified" IN ACCESS EXCLUSIVE MODE;

CREATE TYPE "CommunityKind" AS ENUM ('STUDY_BUDDY', 'TUTOR', 'ROOM', 'ROOMMATE', 'LOST_FOUND', 'JOB');
CREATE TYPE "CommunitySide" AS ENUM ('OFFER', 'SEEK');
CREATE TYPE "PayUnit" AS ENUM ('HOUR', 'SHIFT', 'MONTH');

CREATE TABLE "CommunityPost" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "authorId" TEXT NOT NULL,
    "kind" "CommunityKind" NOT NULL,
    "side" "CommunitySide",
    "title" TEXT,
    "body" TEXT NOT NULL,
    "courseId" TEXT,
    "price" INTEGER,
    "payUnit" "PayUnit",
    "place" TEXT,
    "happenedOn" DATE,
    "search" TEXT NOT NULL,
    "editedAt" TIMESTAMP(3),
    "doneAt" TIMESTAMP(3),
    "hiddenAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "CommunityPost_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CommunitySave" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,

    CONSTRAINT "CommunitySave_pkey" PRIMARY KEY ("id")
);

INSERT INTO "CommunityPost" ("id", "createdAt", "authorId", "kind", "courseId", "body", "search", "hiddenAt")
SELECT "id", "createdAt", "authorId", "kind"::text::"CommunityKind", "courseId", "body", '', "hiddenAt" FROM "StudyPost";

INSERT INTO "CommunityPost" ("id", "createdAt", "authorId", "kind", "title", "body", "search", "hiddenAt")
SELECT "id", "createdAt", "authorId", "kind"::text::"CommunityKind", "title", "body", '', "hiddenAt" FROM "Classified";

-- search của bài cũ: cùng kết quả với toSearch() ở shared. Không dùng unaccent vì nó đổi cả "½", "…".
UPDATE "CommunityPost" SET "search" = trim(regexp_replace(
  replace(regexp_replace(normalize(lower(normalize(concat_ws(' ', "title", "place", "body"), NFC)), NFD),
    '[\u0300-\u036F\u20D0-\u20F0\uFE00-\uFE0F]', '', 'g'), 'đ', 'd'), '[\s\u00A0\u2000-\u200A\u202F\u3000\uFEFF]+', ' ', 'g'));

DO $$ BEGIN
  IF (SELECT count(*) FROM "CommunityPost") <> (SELECT count(*) FROM "StudyPost") + (SELECT count(*) FROM "Classified")
  THEN RAISE EXCEPTION 'Số bài sau khi gộp không khớp, dừng lại.'; END IF;
END $$;

DROP TABLE "StudyPost";
DROP TABLE "Classified";
DROP TYPE "StudyKind";
DROP TYPE "ClassifiedKind";

ALTER TABLE "Attachment" ADD COLUMN "communityPostId" TEXT;

CREATE INDEX "CommunityPost_kind_createdAt_id_idx" ON "CommunityPost"("kind", "createdAt", "id");
CREATE INDEX "CommunityPost_authorId_createdAt_id_idx" ON "CommunityPost"("authorId", "createdAt", "id");
CREATE UNIQUE INDEX "CommunitySave_userId_postId_key" ON "CommunitySave"("userId", "postId");
CREATE INDEX "CommunitySave_userId_createdAt_id_idx" ON "CommunitySave"("userId", "createdAt", "id");
CREATE INDEX "Attachment_communityPostId_idx" ON "Attachment"("communityPostId");

ALTER TABLE "CommunityPost" ADD CONSTRAINT "CommunityPost_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CommunityPost" ADD CONSTRAINT "CommunityPost_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CommunitySave" ADD CONSTRAINT "CommunitySave_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CommunitySave" ADD CONSTRAINT "CommunitySave_postId_fkey" FOREIGN KEY ("postId") REFERENCES "CommunityPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_communityPostId_fkey" FOREIGN KEY ("communityPostId") REFERENCES "CommunityPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
