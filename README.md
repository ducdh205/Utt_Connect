# UTT Connect

Mạng xã hội nội bộ cho sinh viên và giảng viên UTT: bảng tin, hội nhóm, nhắn tin, lớp học phần, tài liệu, hỏi đáp, trợ lý AI theo môn, chợ sinh viên, kiểm duyệt. Đây là **bản demo** chạy trên dữ liệu giả.

## Dự án gồm những gì

| Thư mục | Là gì |
| --- | --- |
| `frontend/` | Giao diện web người dùng nhìn thấy (Next.js, React, Tailwind) |
| `backend/` | Máy chủ: xử lý nghiệp vụ, đọc ghi cơ sở dữ liệu (NestJS, Prisma) |
| `shared/` | Kiểu dữ liệu và hằng số mà cả hai bên cùng dùng |
| `e2e/` | Kiểm thử tự động bằng trình duyệt (Playwright) |
| `scripts/`, `infra/` | Lệnh chạy demo, cấu hình Docker |
| `docs/` | Tài liệu |

```
Trình duyệt ──> frontend ──(gọi /api/...)──> backend ──> Postgres (dữ liệu)
                                                    ├──> Redis (phiên đăng nhập, hàng đợi)
                                                    └──> MinIO (ảnh, tệp)
```

## Đọc code từ đâu

Chọn **một tính năng** rồi đi theo nó từ đầu tới cuối. Ví dụ "đăng bài lên bảng tin":

1. [frontend/components/feed/PostComposer.tsx](frontend/components/feed/PostComposer.tsx): ô soạn bài. Bấm Đăng thì gọi `POST /api/posts`.
2. [backend/src/controllers/feed.controller.ts](backend/src/controllers/feed.controller.ts): nhận yêu cầu đó, gọi `posts.createPost(...)`. Controller chỉ nhận và chuyển, không xử lý.
3. [backend/src/services/feed/posts.service.ts](backend/src/services/feed/posts.service.ts): hàm `createPost` kiểm tra quyền, kiểm tra nội dung, lưu vào cơ sở dữ liệu. **Phần đáng đọc nhất nằm ở đây.**
4. [backend/src/models/feed.model.ts](backend/src/models/feed.model.ts): dữ liệu gửi lên phải có dạng gì, dữ liệu trả về trông ra sao.

Mọi tính năng khác đều đi đúng đường này: **component → controller → service → model**.

## Backend

```
backend/src/
  main.ts          khởi động máy chủ
  app.module.ts    ghép mọi thứ bên dưới lại
  controllers/     danh sách đường dẫn API, mỗi tệp một nhóm
  services/        xử lý nghiệp vụ, chia theo khối (bảng dưới)
  models/          schema.prisma (các bảng) và dạng dữ liệu vào, ra
  middlewares/     chạy trước controller: kiểm tra đăng nhập, vai trò; và bắt lỗi
  config/          biến môi trường, kết nối Postgres, Redis, MinIO
  utils/           hàm nhỏ dùng chung
  migrations/      lịch sử thay đổi bảng (Prisma tự sinh, không sửa tay)
backend/seeds/     tạo dữ liệu demo
backend/test/      kiểm thử
```

| Khối trong `services/` | Lo việc gì |
| --- | --- |
| `auth` | Đăng nhập, phiên, thiết bị đăng nhập |
| `users` | Hồ sơ, tìm người, quản trị tài khoản |
| `classes` | Lớp học phần, nhập danh sách Excel, nhóm bài tập, hạn nộp, kết thúc lớp |
| `chat` | Hội thoại, tin nhắn, bình chọn, tệp đính kèm, kết nối thời gian thực |
| `feed` | Bài viết, bình luận, cảm xúc, trang chính thức, sự kiện |
| `groups` | Hội nhóm người dùng tự lập: thành viên, duyệt và ghim bài. `group-access.service.ts` là nơi duy nhất quyết định ai xem được bài trong nhóm |
| `documents` | Kho tài liệu của môn |
| `learning` | Hỏi đáp, kinh nghiệm môn học. `course-access.service.ts` là nơi duy nhất quyết định ai đọc được câu hỏi, câu trả lời, kinh nghiệm của ai |
| `ai` | Trợ lý AI trả lời dựa trên tài liệu |
| `market` | Chợ sinh viên |
| `community` | Cộng đồng: đăng, tìm, lọc, lưu bài ở sáu mục (bạn học, gia sư, phòng trọ, ở ghép, đồ thất lạc, việc làm); điểm đóng góp. `community-access.service.ts` là nơi duy nhất quyết định ai xem được bài |
| `moderation` | Báo cáo, chặn, hạn chế, nhật ký |
| `notifications` | Thông báo trong ứng dụng và thông báo đẩy. `notify-settings.service.ts` lọc theo lựa chọn của từng người: loại thông báo, hội nhóm |
| `demo` | Tua đồng hồ, chỉ có ở bản demo |

Thêm service hoặc controller mới thì khai báo trong `services/index.ts` hoặc `controllers/index.ts`.

## Frontend

```
frontend/
  app/             mỗi thư mục là một trang: app/(main)/market là trang /market
  app/gioi-thieu/  trang giới thiệu, hiện ở / khi chưa đăng nhập (proxy.ts lo việc này)
  app/globals.css  mọi màu, bóng, tốc độ chuyển động, giao diện sáng và tối
  app/fonts/       phông Hanken Grotesk, tách chữ Việt và chữ Latin
  components/      các mảnh giao diện, chia theo tính năng (feed, chat, market, ...)
  components/ui/   mảnh dùng chung: nút, hộp thoại, thẻ, ảnh đại diện
  components/shell/  khung ngoài: menu trái (máy tính), thanh trên và thanh dưới (điện thoại)
  components/landing/  các phần của trang giới thiệu, chín khối thả rơi
  lib/             gọi API (api.ts), dữ liệu chat, định dạng ngày giờ
```

Tên thư mục trong `components/` phần lớn trùng tên khối của backend, nên tìm một bên là đoán được bên kia.

## Chạy thử

Cần Windows 11 có **WSL2** (Ubuntu), **Docker** và **Node 24**. Mọi lệnh chạy **trong WSL**, tại thư mục dự án.

```bash
cp .env.example .env     # chỉ làm lần đầu
npm install
npm run demo             # dựng dữ liệu demo từ đầu rồi chạy
```

Mở <http://localhost:8080>. Lưu ý: `npm run demo` **xóa dữ liệu cũ**; muốn giữ thì dùng `npm run demo:serve`.

| Lệnh | Dùng khi |
| --- | --- |
| `npm run dev` | Đang sửa code |
| `npm run demo:serve` | Chạy lại demo, giữ dữ liệu |
| `npm run demo:reset` | Đưa dữ liệu demo về ban đầu |
| `npm run tunnel` | Mở link cho người khác dùng thử |
| `npm test` | Chạy kiểm thử của shared và backend |
| `npm run e2e` | Chạy kiểm thử bằng trình duyệt (ghi vào dữ liệu demo) |

Tài khoản demo (đăng nhập bằng email và **mã truy cập**, không có mật khẩu):

| Tài khoản | Mã truy cập |
| --- | --- |
| `sv1@demo.test` ... `sv120@demo.test` (sinh viên), `gv1@demo.test` ... `gv5@demo.test` (giảng viên) | `DEMO_PASSCODE` (đổi giá trị này trong `.env`) |
| `admin@demo.test`, `mod@demo.test` | `DEMO_STAFF_PASSCODE` (đổi giá trị này trong `.env`) |

`sv1` và `sv2` cùng học lớp INT1340-01 của `gv1`, dùng cho kịch bản 10 phút (mục 7 của `utt-connect-plan.md`).

## Tài liệu khác

- [docs/van-hanh.md](docs/van-hanh.md): chạy demo chi tiết, mở link công khai, kiểm thử, biến môi trường. **Đọc trước khi mở link cho người ngoài.**
- [docs/huong-dan-dung-thu.md](docs/huong-dan-dung-thu.md): dành cho người dùng thử.
- [Bản thiết kế](docs/superpowers/specs/2026-12-08-utt-connect-design.md) và [docs/plan.md](docs/plan.md): viết trước khi sắp xếp lại thư mục, nên còn ghi đường dẫn cũ: `apps/api` nay là `backend`, `apps/web` là `frontend`, `packages/shared` là `shared`.
