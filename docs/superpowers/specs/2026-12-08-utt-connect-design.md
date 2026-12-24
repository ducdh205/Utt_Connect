# UTT Connect: Thiết kế bổ sung cho bản demo

Ngày: 2026-12-08
Đi kèm: [utt-connect-plan.md](../../../utt-connect-plan.md). Tệp đó là spec chính (mục 1–8). Tài liệu này chỉ ghi phần **thêm hoặc chốt lại** so với kế hoạch gốc. Hai tệp mâu thuẫn thì theo tệp này.

## 1. Mục đích và lý do

Kế hoạch gốc giữ nguyên: mạng xã hội nội bộ UTT xoay quanh **lớp học phần**, demo đủ tính năng trước rồi mới chạy thật ở trường.

Điểm mới quyết định nhiều chi tiết: **người dùng đầu tiên là sinh viên và giảng viên dùng thử trên điện thoại của chính họ**. Họ không chỉ ngồi xem trình diễn. Vì vậy cần:

- Mở được từ xa qua link HTTPS, cài được lên màn hình chính (PWA), có thông báo đẩy.
- Màn hình điện thoại 375px phải trau chuốt. Chat phải nhanh và ổn định.
- Đăng nhập phải đủ an toàn khi link công khai.

## 2. Mục tiêu, không làm, phản mục tiêu

**Mục tiêu**
- Làm đủ 14 việc của kế hoạch gốc, theo đúng thứ tự và cách dừng sau mỗi chặng.
- Người dùng thử mở link trên điện thoại, đăng nhập bằng tài khoản demo, dùng được chat, lớp, tài liệu, chợ.
- Giao diện sáng, dùng đúng bảng màu ở mục 5.

**Không làm** (ngoài các mục "Ngoài phạm vi" của kế hoạch gốc)
- Chế độ tối.
- Đăng nhập Google/Microsoft thật trong đợt dùng thử. Mã vẫn viết và kiểm thử theo Việc 2 nhưng không bật.
- Máy chủ VPS và tên miền riêng.

**Phản mục tiêu** (chạy được vẫn tính là hỏng)
- Ai có link cũng đăng nhập được thành `admin@demo.test`.
- Trên điện thoại chữ quá nhỏ, nút khó bấm, hoặc thanh dưới che nội dung.
- Mạng 4G chập chờn làm mất hoặc nhân đôi tin nhắn.
- Người dùng thử nhập thông tin cá nhân thật mà không được nhắc rằng đây là bản thử và dữ liệu sẽ bị xóa.

## 3. Ràng buộc môi trường (đã chốt)

- **Chạy trong WSL2 Ubuntu 26.04.** Node 24 LTS, Docker 29 và Compose 2.40 đều có sẵn. Không dùng Node trên Windows để chạy dự án.
- **Mã nằm ở `e:\Utt_Connect`**, tức `/mnt/e/Utt_Connect` trong WSL. Gốc repo chính là thư mục này, không tạo thêm thư mục con `utt-connect/`. Hệ quả:
  - Chạy mọi lệnh `npm`, `git`, `docker` **trong WSL**.
  - `.gitattributes` đặt `* text=auto eol=lf`.
  - Hot reload bật polling: `WATCHPACK_POLLING=true` cho Next.js, `CHOKIDAR_USEPOLLING=true` cho các công cụ theo dõi tệp khác. NestJS dùng `nest start --watch` với `watchOptions` polling trong `tsconfig`.
  - Chấp nhận `npm install` chậm hơn so với để mã trong `~`.
- Trên máy đang có bộ container `homestay-*`. Caddy của nó chiếm cổng 80/443. Mọi cổng của UTT Connect lấy từ `.env`, mặc định: Postgres `5432`, Redis `6379`, MinIO `9000`/`9001`, API `4000`, Web `3000`, proxy `8080`. Tên project Compose là `uttconnect` để không lẫn container.
- Kế hoạch gốc ghi "Node.js bản LTS": Node 24 đáp ứng. Ghi `"engines": {"node": ">=24"}`.

## 4. Các hướng đã cân nhắc

**Môi trường chạy dịch vụ**
| Hướng | Được | Mất | Kết quả |
| --- | --- | --- | --- |
| Docker trong WSL | Giống lúc chạy thật, có sẵn trên máy | Phải chạy qua WSL | **Chọn** |
| Bản nhúng (PGlite, Redis giả) | Không cần Docker | Khác môi trường thật, phải chuyển lại sau | Bỏ |
| Dịch vụ đám mây | Không cần máy mạnh | Lệ thuộc mạng, phải giữ khóa | Bỏ |

**Nơi để mã**: `~/utt-connect` nhanh hơn nhiều. Bạn chọn `e:\Utt_Connect` để mở thẳng từ Windows, chấp nhận chậm hơn.

**Cách cho người dùng thử vào**
| Hướng | Được | Mất | Kết quả |
| --- | --- | --- | --- |
| Tunnel từ máy này | Miễn phí, có HTTPS ngay | Máy phải bật suốt thời gian thử | **Chọn** |
| VPS và tên miền | Chạy 24/7 | Tốn tiền, thêm việc triển khai | Bỏ |
| Chỉ trình diễn local | Đơn giản | Người khác không tự dùng được | Bỏ |

**Đăng nhập khi thử**: tài khoản demo có sẵn, không dùng OAuth thật.

## 5. Bảng màu và giao diện

Làm lại ngày 2026-12-24 theo [bản thiết kế giao diện mới](2026-12-23-lam-moi-giao-dien-design.md). Chi tiết chuyển động, từng màn hình và bản mẫu nằm ở đó; mục này chỉ ghi quy tắc chung.

Hai giao diện, sáng và tối, mặc định theo máy, đổi được ở **Cài đặt**. Màu chủ đạo vẫn là xanh tím than.

Mọi màu khai báo một chỗ, là biến CSS trong `frontend/app/globals.css`; `tailwind.config.ts` chỉ đặt tên lớp cho chúng. Không viết mã màu cứng trong component. Các biến hay dùng:

| Biến | Sáng | Tối | Dùng cho |
| --- | --- | --- | --- |
| `--canvas` | `#f2f2f8` | `#11101a` | Nền trang |
| `--surface` | `#fff` | `#1b1a28` | Thẻ, menu trái, thanh trên và thanh dưới |
| `--raised` | `#fff` | `#262538` | Lớp nổi: menu, hộp thoại |
| `--brand` | `#262262` | `#bdb9ff` | Logo, mục đang chọn, bong bóng tin nhắn của mình |
| `--accent` | `#f79421` | `#f79421` | Việc cần người dùng để ý: nút chính, số chưa đọc, hạn gần |
| `--info` | `#4a43b5` | `#a9a4ff` | Liên kết, nhãn chủ đề, viền khi đi bằng bàn phím |
| `--ink`, `--muted` | `#1d1c30`, `#5b5a72` | `#edecf6`, `#aeacc4` | Chữ thân bài, chữ phụ |
| `--line`, `--field` | `#dcdbe8`, `#8a89a3` | `#343349`, `#7f7d9c` | Đường kẻ, viền ô nhập |

Ngoài ra có màu riêng cho ô chủ đề bài viết, bìa lớp, ảnh đại diện chữ cái và trang giới thiệu.

**Quy tắc màu**
- Chữ thường đạt tương phản 4,5:1 trở lên ở cả hai giao diện. Trên nền cam dùng chữ tối, không dùng chữ trắng.
- Cam chỉ có nghĩa "cần bạn". Mục đang chọn dùng xanh tím, không dùng cam.
- Đi bằng bàn phím tới đâu cũng thấy viền 3px màu `--info`.

**Chữ:** Hanken Grotesk, nằm sẵn trong `frontend/app/fonts` (hai tệp: chữ có dấu tiếng Việt và chữ Latin), không tải từ ngoài. Thân bài 16px.

**Bố cục điện thoại (375px)**
```
┌─────────────────────────────┐
│ [UTT] Connect        🔍  🔔 │  thanh trên, nền --surface
├─────────────────────────────┤
│ nền --canvas                │
│ ┌─────────────────────────┐ │
│ │ Nguyễn Văn A            │ │
│ │ 2 giờ trước · Học tập   │ │  nhãn chủ đề --info
│ │ nội dung                │ │
│ │ Thích        Bình luận  │ │
│ └─────────────────────────┘ │
├─────────────────────────────┤
│ Bảng tin · Tin nhắn · Lớp học · Lịch · Chợ · Menu │
└─────────────────────────────┘
```

Trong một cuộc trò chuyện thì thanh dưới ẩn đi, nhường chỗ cho ô nhập tin.

**Máy tính (≥1024px)**
```
┌──────────────┬──────────────────────────────┬──────────────┐
│ [UTT] Connect│                              │ Hạn nộp sắp  │
│ 🔍 Tìm kiếm  │                              │ tới, người   │
│ Bảng tin     │          nội dung            │ liên hệ      │
│ Tin nhắn     │                              │ (bảng tin,   │
│ Lớp học …    │                              │ từ 1280px)   │
│ tài khoản  ⋯ │                              │         (💬) │
└──────────────┴──────────────────────────────┴──────────────┘
```

Menu trái thay cho cả thanh trên lẫn thanh dưới. **Thông báo** mở bảng ngay cạnh menu; nút tròn góc dưới phải mở **Đoạn chat** nhanh. Trang chat chia hai cột: danh sách hội thoại và khung tin.

**Chưa đăng nhập** mở `/` thì thấy trang giới thiệu (`frontend/components/landing`); mở địa chỉ khác thì về trang đăng nhập.

Vùng bấm tối thiểu 44×44px. Không trang nào cuộn ngang từ 320 tới 1920px. Chừa `env(safe-area-inset-bottom)` cho thanh dưới. Máy bật "giảm chuyển động" thì các hiệu ứng tắt.

## 6. Thay đổi so với kế hoạch gốc

### 6.1 Một địa chỉ duy nhất qua proxy (Việc 1)
Thêm dịch vụ `proxy` (Caddy) vào `docker-compose.yml`, nghe cổng `8080`:
- `/api/*` và `/socket.io/*` chuyển tới API `:4000` (có hỗ trợ WebSocket)
- còn lại chuyển tới Web `:3000`

Trình duyệt chỉ thấy một địa chỉ, nên cookie `SameSite=Lax` chạy đúng và không cần CORS. Tunnel trỏ vào `8080`. Khi phát triển, vào thẳng `http://localhost:8080`.
Kiểm thử thêm: `GET /api/health` qua `:8080` trả 200, và socket nối được qua `:8080`.

### 6.2 Đăng nhập demo có mã truy cập (Việc 2)
Link tunnel là công khai, nên `POST /auth/demo` cần thêm `passcode`:
- `DEMO_PASSCODE` cho tài khoản sinh viên và giảng viên. Mã này phát cho người dùng thử.
- `DEMO_STAFF_PASSCODE` cho `admin@`, `mod@`. Chỉ bạn giữ.
- Sai mã trả 401. Mỗi IP có tối đa 10 lần thử trong 15 phút (đếm trong Redis), quá thì trả 429.
- Trang `/login` khi `DEMO_MODE=true`: ô email và ô mã truy cập, kèm dòng "Bản dùng thử: dữ liệu sẽ bị xóa, đừng nhập thông tin cá nhân thật."

Kiểm thử thêm: sai `passcode` → 401; mã sinh viên mà vào `admin@` → 401; lần thử thứ 11 → 429.

### 6.3 Thông báo đẩy (Việc 5, Việc 9)
Kế hoạch gốc có nhắc "giờ yên lặng thì không đẩy", nên cần có Web Push thật:
- Thêm bảng `PushSubscription` (userId, endpoint unique, p256dh, auth) vào module notifications. Khóa VAPID để trong `.env` (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`).
- `notify()` lưu Notification, phát `notification:new` qua socket, rồi gửi Web Push qua hàng đợi BullMQ. Endpoint trả 404 hoặc 410 thì xóa subscription.
- Việc 9 bỏ qua bước đẩy khi đang trong giờ yên lặng.
- Trang `/settings` có nút bật thông báo. Trên iPhone chỉ hiện nút này khi app đã được cài lên màn hình chính (iOS 16.4 trở lên).

Kiểm thử thêm: subscription trả 410 thì bị xóa. Trong giờ yên lặng thì hàng đợi push không có job.

### 6.4 Tunnel và hướng dẫn dùng thử (Việc 14)
- `npm run tunnel` mở tunnel tới `:8080`. Mình chọn **ngrok với tên miền tĩnh miễn phí**: link cố định thì PWA đã cài không bị hỏng khi khởi động lại. Cách này cần bạn tạo tài khoản ngrok miễn phí và đặt `NGROK_AUTHTOKEN`, `NGROK_DOMAIN` trong `.env`. Nếu chưa có hai biến này, script tự chuyển sang `cloudflared` quick tunnel (không cần tài khoản, nhưng mỗi lần chạy ra link khác).
- `APP_ORIGIN` lấy từ biến môi trường để cookie, manifest và Web Push dùng đúng địa chỉ.
- Thêm `docs/huong-dan-dung-thu.md`: mở link, cài lên màn hình chính trên Android và iPhone, bật thông báo, danh sách tài khoản demo (`sv3`–`sv30`, `gv2`–`gv5`) và mã truy cập.

### 6.5 Thứ tự ưu tiên khi trau chuốt
Thứ tự 14 việc giữ nguyên. Hết mỗi chặng, trước khi báo bạn, kiểm tra các màn hình của chặng đó ở 375px bằng Playwright (ảnh chụp màn hình). Chat (Việc 4) phải đo được: tin hiện bên máy nhận dưới 1 giây khi chạy local.

## 7. Phần để người xây dựng tự quyết
- Thư viện component (khuyên dùng shadcn/ui, theo token màu ở mục 5), bộ biểu tượng (khuyên dùng lucide).
- Thư viện đọc Excel (khuyên dùng `exceljs`, đọc ô dạng chuỗi), kiểm tra loại tệp (`file-type`), tách chữ PDF (`pdf-parse`).
- Bố cục chi tiết từng trang, miễn theo mục 5.

## 8. Câu hỏi còn mở (không chặn việc làm)
- Bạn có muốn tạo tài khoản ngrok để có link cố định không? Không tạo thì dùng cloudflared, mỗi lần chạy ra link mới.
- Các câu hỏi ở mục 8 của kế hoạch gốc vẫn giữ nguyên.
