-- Chỉ mục HNSW cho tìm gần đúng theo cosine (toán tử <=>) trên vector 384 chiều.
CREATE INDEX "DocumentChunk_embedding_cosine_idx" ON "DocumentChunk" USING hnsw ("embedding" vector_cosine_ops);
