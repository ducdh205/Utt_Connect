# Tải bài trên bảng tin: kế hoạch thực hiện

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Báo có bài mới, giữ ảnh bài viết trong trình duyệt, chừa chỗ cho ảnh và báo lỗi tải tiếp đúng chỗ.

**Architecture:** API thêm một lệnh đếm bài mới và ghi kích thước ảnh lúc tải lên. Web coi danh sách bảng tin trong React Query là nguồn duy nhất: không tự tải lại, mọi thao tác trên bài ghi vào đó.

**Tech Stack:** NestJS, Prisma, Next.js, React Query, Jest, Playwright. Không thêm thư viện.

**Spec:** [2026-12-23-tai-bai-bang-tin-design.md](../specs/2026-12-23-tai-bai-bang-tin-design.md)

## Global Constraints

- Chữ trên giao diện bằng tiếng Việt; vùng bấm ít nhất 44px; dùng token màu có sẵn.
- Hỏi bài mới mỗi 60 giây; đếm tối đa 100; ảnh giữ 86400 giây.
- Ảnh chat giữ `private, no-store`.
- Không chạy e2e vào stack đang có người dùng.

## Review Focus

- Ảnh chụp dọc bằng điện thoại (EXIF xoay 90°): khung phải dọc (Việc 1).
- Tệp ảnh cụt hoặc hỏng: vẫn tải lên được, kích thước rỗng (Việc 1).
- Bài làm mốc đã bị xóa: vẫn đếm đúng (Việc 2).
- Thả cảm xúc hoặc xóa bài, sang trang khác rồi quay lại: không trở về trạng thái cũ (Việc 3).
- Bấm nút bài mới lúc mất mạng: danh sách đang đọc còn nguyên, bấm lại được (Việc 3).

### Việc 1: Ảnh bài viết (kích thước và bộ nhớ đệm)

**Files:** tạo `backend/src/utils/image-size.ts`, migration `20261223090000_attachment_size`; sửa `schema.prisma`, `attachments.service.ts`, `uploads.controller.ts`, `feed.model.ts`, `posts.service.ts`, `shared/src/dto/feed.ts`; test `image-size.spec.ts`, `feed.spec.ts`.

**Produces:** `imageSize(buf: Buffer): { width: number; height: number } | null`; `PostDto.images[]` có `width: number | null`, `height: number | null`; `open()` trả thêm `cacheable: boolean`.

- [x] Test: PNG 1×1; JPEG ngang; JPEG có EXIF hướng 6 đổi chiều; tệp cụt → `null`
- [x] Test: ảnh bài có `cache-control: private, max-age=86400, immutable` và `vary` chứa `Cookie`; ảnh chưa đăng vẫn `private, no-store`
- [x] Chạy thấy hỏng, viết mã, chạy lại thấy đạt

### Việc 2: Đếm bài mới

**Files:** sửa `feed.controller.ts`, `posts.service.ts`, `shared/src/dto/feed.ts`; test `feed.spec.ts`.

**Produces:** `GET /api/feed/new-count?after=<id bài>&topic=` → `NewPostCountDto { count: number }`. Không có `after`, hoặc không còn bài đó, thì đếm tất cả.

- [x] Test: đếm đúng theo mốc, theo chủ đề, bỏ bài ẩn, mốc đã ẩn vẫn đúng, cùng `createdAt` xét theo id, trần 100, chủ đề sai → 422
- [x] Chạy thấy hỏng, viết mã, chạy lại thấy đạt

### Việc 3: Giao diện bảng tin

**Files:** tạo `frontend/lib/post-cache.ts`, `frontend/components/feed/PostList.tsx`, `frontend/components/feed/NewPostsPill.tsx`; sửa `FeedView.tsx`, `PostCard.tsx`, `ImageGrid.tsx`, `ProfileView.tsx`, `PageDialog.tsx`, `ReportItem.tsx`, `ReportHistory.tsx`; test `e2e/feed.spec.ts`.

**Produces:** `patchPost(qc, id, change)`, `removePost(qc, id)`; `PostList` nhận `watchNew?: boolean`.

- [x] E2E: nút hiện đúng số, bài chưa chen vào, bấm thì lên đầu và có bài
- [x] E2E: bấm nút lúc lỗi mạng thì danh sách còn nguyên, bấm lại được
- [x] E2E: thả cảm xúc và xóa bài, sang trang khác rồi quay lại vẫn đúng
- [x] E2E: tải tiếp lỗi thì có "Thử lại" ở cuối, không gọi lặp; bấm thì tải tiếp
- [x] E2E: ảnh chưa tải xong đã có khung đúng tỉ lệ

### Việc 4: Kiểm chứng và đưa về dự án

- [x] Toàn bộ Jest, kiểm tra kiểu, `next build`, e2e trên CSDL và cổng riêng
- [x] Xem ảnh chụp nút ở 375px và 1280px
- [x] Chạy migration trên CSDL phát triển rồi mới chép mã về, để API đang chạy không lỗi
