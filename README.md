# UTT Connect

Mạng xã hội nội bộ cho sinh viên và giảng viên UTT: bảng tin, nhắn tin thời gian thực, lớp học phần, kho tài liệu, hỏi đáp, trợ lý AI theo môn, chợ sinh viên, kiểm duyệt. Bản này là **bản demo** chạy trên dữ liệu giả (email đuôi `@demo.test`), dùng thử trên điện thoại qua link HTTPS.

Monorepo npm workspaces: `apps/api` (NestJS 11, Prisma 7), `apps/web` (Next.js 16 PWA, Tailwind 4), `packages/shared`, `e2e` (Playwright). Hạ tầng Docker: Postgres 17 + pgvector, Redis 7, MinIO, Caddy (proxy gộp web, API, socket về `:8080`).

Tài liệu cho người dùng thử: [docs/huong-dan-dung-thu.md](docs/huong-dan-dung-thu.md). Thiết kế: [docs/superpowers/specs/2026-12-08-utt-connect-design.md](docs/superpowers/specs/2026-12-08-utt-connect-design.md).

## Yêu cầu

- Windows 11 với **WSL2** (Ubuntu). Mọi lệnh bên dưới chạy **trong WSL**, tại thư mục repo. Nên clone repo vào ổ Linux của WSL (`~/utt-connect`); để trên `/mnt/e` vẫn chạy được nhưng chậm hơn (API lên lần đầu mất vài phút).
- **Docker Engine** trong WSL (hoặc Docker Desktop bật tích hợp WSL), có lệnh `docker compose`.
- **Node 24** (`node -v` phải ra `v24.x`).
- Tùy chọn để mở link công khai: `cloudflared` hoặc `ngrok` (xem mục Tunnel).

## Chạy demo

```bash
cp .env.example .env        # đổi DEMO_PASSCODE, DEMO_STAFF_PASSCODE nếu định mở link công khai
npm install
npm run demo
```

`npm run demo` làm lần lượt: dựng Docker (Postgres, Redis, MinIO, Caddy), `prisma migrate reset`, seed người dùng/môn/lớp, seed nội dung (40 bài viết, 200 tin nhắn, 15 tài liệu PDF đã nạp cho trợ lý AI, 12 tin bán, 1 trang CLB kèm 2 sự kiện, 1 bài "xấu" để thử báo cáo), rồi chạy API và web. Khi xong sẽ in địa chỉ và danh sách tài khoản. Mở <http://localhost:8080>.

Đặt lại dữ liệu về trạng thái ban đầu (xóa bảng và Redis, seed lại; API và web đang chạy thì cứ để nguyên, dự kiến dưới 2 phút):

```bash
npm run demo:reset
```

Tài khoản demo (đăng nhập bằng email và **mã truy cập**, không có mật khẩu):

| Tài khoản | Mã truy cập |
| --- | --- |
| `sv1@demo.test` ... `sv120@demo.test` (sinh viên), `gv1@demo.test` ... `gv5@demo.test` (giảng viên) | `DEMO_PASSCODE` (mặc định `demo-passcode`) |
| `admin@demo.test`, `mod@demo.test` | `DEMO_STAFF_PASSCODE` (mặc định `demo-staff-passcode`) |

`sv1` và `sv2` cùng học lớp INT1340-01 của `gv1`, dùng cho kịch bản 10 phút (mục 7 của `utt-connect-plan.md`).

### Ghi chú vận hành

- **Giữ một cửa sổ terminal WSL mở** suốt lúc demo hoặc tunnel chạy. Máy ảo WSL tự ngủ khi không còn phiên `wsl.exe` nào, kéo theo Docker, API, web và tunnel cùng dừng.
- Sửa mã web (`apps/web`) xong thì **khởi động lại sạch `next dev`** (Ctrl+C rồi chạy lại), đừng chỉ chờ hot reload: client đang chạy bằng mã cũ sẽ gây lỗi khó hiểu.
- Sửa `packages/shared` thì chạy `npm run build:shared` rồi khởi động lại API (API đọc shared qua `dist`).
- Đừng để hai tiến trình `nest start --watch` chạy chồng nhau (làm hỏng `dist`). Nếu `dist` mất, xóa `apps/api/tsconfig.build.tsbuildinfo` rồi chạy lại.
- API lên lần đầu trên `/mnt/e` mất khoảng 2,5 phút.

## Tunnel (mở link HTTPS cho người dùng thử)

```bash
npm run tunnel
```

- Có `NGROK_AUTHTOKEN` và `NGROK_DOMAIN` (tên miền tĩnh miễn phí của ngrok) trong `.env`: script chạy `ngrok http --domain=$NGROK_DOMAIN $PROXY_PORT`. Link cố định nên PWA đã cài không bị hỏng khi khởi động lại.
- Không có: script chạy `cloudflared tunnel --url http://localhost:$PROXY_PORT` (không cần tài khoản, mỗi lần chạy ra một link khác).
- Thiếu cả hai công cụ: script in lệnh cài đặt. Script không tạo tài khoản nào.

**Sau khi có link, đặt `APP_ORIGIN` trong `.env` bằng đúng link đó (ví dụ `APP_ORIGIN=https://ten-cua-ban.ngrok.app`) rồi khởi động lại API.** Khi `APP_ORIGIN` bắt đầu bằng `https`, cookie phiên có thuộc tính `Secure`; để sai thì đăng nhập xong vẫn bị đẩy về `/login`. Manifest và Web Push cũng dùng giá trị này.

Lưu ý bảo mật: link công khai thì ai có link và mã truy cập đều vào được. Đổi `DEMO_PASSCODE` và `DEMO_STAFF_PASSCODE` khỏi mặc định trước khi mở tunnel, chỉ phát mã sinh viên/giảng viên, giữ riêng mã quản trị. Không dùng `DEMO_MODE=true` ở môi trường thật (API từ chối khởi động nếu `NODE_ENV=production` và `DEMO_MODE=true`).

**Thông báo đẩy trên iPhone** chỉ hoạt động khi app đã được thêm vào màn hình chính (iOS 16.4 trở lên). Xem hướng dẫn cài ở `docs/huong-dan-dung-thu.md`.

## Kiểm thử

Cần Docker đang chạy (kiểm thử API dùng Postgres thật, DB `uttconnect_test`, và Redis DB 1; cấu hình ở `.env.test`).

```bash
npm test            # Jest: gói shared và API (chạy --runInBand)
npm run e2e         # Playwright toàn bộ (cần demo đang chạy hoặc để Playwright tự bật API/web)
npm run e2e -- demo # chỉ kịch bản 7 bước, chạy ở 1280px và 375px
npm run shots       # ảnh chụp 375px vào e2e/screenshots/
```

Chạy `npm run demo:reset` sau mỗi lần chạy e2e để dữ liệu demo sạch (bước 7 của kịch bản lưu trữ lớp KTE1205-01, các bước khác thêm tin và nhóm).

### Playwright trong WSL

WSL thường thiếu thư viện hệ thống của Chromium (`libnss3`...) và không có `sudo`. Cách đã dùng: tải gói `.deb` rồi giải nén vào thư mục riêng, không cần cài vào hệ thống.

```bash
npx playwright install chromium          # tải trình duyệt (một lần)
mkdir -p ~/pwlibs/debs ~/pwlibs/root && cd ~/pwlibs/debs
apt-get download libnss3 libnspr4        # hai gói này kéo theo các thư viện libnss khác
for f in *.deb; do dpkg -x "$f" ~/pwlibs/root; done
cd -
```

Trước mỗi lần chạy e2e trong phiên terminal đó:

```bash
export LD_LIBRARY_PATH=$HOME/pwlibs/root/usr/lib/x86_64-linux-gnu
npm run e2e
```

Nếu Chromium vẫn báo thiếu thư viện, chạy `ldd` trên tệp thực thi chrome trong `~/.cache/ms-playwright/` để xem còn thiếu gói nào, tải bằng `apt-get download` và giải nén tiếp vào `~/pwlibs/root`. Máy có `sudo` thì chỉ cần `npx playwright install-deps chromium`.

### Kiểm tra PWA có cài được không

```bash
npx lighthouse http://localhost:8080 --only-categories=pwa --chrome-flags="--headless=new"
```

Hoặc mở <http://localhost:8080> bằng Chrome, DevTools, thẻ Application, mục Manifest: không có lỗi và có nút "Install". Kiểm tra tự động manifest và biểu tượng nằm trong `e2e/demo.spec.ts` (test "PWA").

## Cấu trúc nhanh

```
apps/api      NestJS: auth, users, classes, chat, documents, feed, market, learning, ai, moderation, notifications, admin
apps/web      Next.js App Router (PWA: public/manifest.webmanifest, public/icons, public/sw.js)
packages/shared  kiểu dữ liệu, hằng số, hàm dùng chung
e2e           Playwright (demo.spec.ts là kịch bản 7 bước)
scripts       demo.ts (npm run demo / demo:reset), tunnel.sh (npm run tunnel)
infra         Caddyfile, khởi tạo Postgres
```

Biểu tượng PWA (chữ "UC" trắng trên nền `#262262`) sinh bằng `npm run icons -w apps/web`; kết quả đã nằm sẵn trong `apps/web/public/icons`.

## Biến môi trường

Xem `.env.example` (đã chú thích). Các biến chính: `APP_ORIGIN`, `DEMO_MODE`, `DEMO_PASSCODE`, `DEMO_STAFF_PASSCODE`, `NGROK_AUTHTOKEN`, `NGROK_DOMAIN`, `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` (sinh bằng `npx web-push generate-vapid-keys --json` nếu muốn thử thông báo đẩy), `AI_PROVIDER` (mặc định `fake`, không gọi mạng). Không commit `.env` hay khóa thật.
