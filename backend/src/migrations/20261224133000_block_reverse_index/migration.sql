-- Tìm nhanh "ai đã chặn người này": bảng tin và tìm kiếm hỏi cả hai chiều chặn.
CREATE INDEX "Block_blockedId_idx" ON "Block"("blockedId");
