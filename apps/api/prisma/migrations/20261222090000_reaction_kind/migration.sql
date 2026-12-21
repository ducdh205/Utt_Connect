-- Cảm xúc nhiều loại; lượt thích cũ là LIKE.
ALTER TABLE "Reaction" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'LIKE';
