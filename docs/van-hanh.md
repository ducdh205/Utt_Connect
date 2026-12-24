# Vận hành UTT Connect

Chi tiết cho người chạy demo, mở link cho người khác dùng thử và chạy kiểm thử. Mới vào dự án thì đọc [README](../README.md) trước.

## Demo chạy như thế nào

`npm run demo` làm lần lượt: dựng Docker (Postgres, Redis, MinIO, Caddy), `prisma migrate reset`, seed người dùng/môn/lớp, seed nội dung (40 bài viết, 200 tin nhắn, 15 tài liệu PDF đã nạp cho trợ lý AI, 12 tin bán, 4 hội nhóm, 21 bài Cộng đồng, 1 trang CLB kèm 2 sự kiện, 1 bài "xấu" để thử báo cáo), rồi **build** API (`nest build`) và web (`next build`) và chạy bản build (`node dist/main.js`, `next start`) sau Caddy. Người dùng thử luôn được phục vụ bằng bản build: không có socket HMR (link cloudflared không tự tải lại trang), không biên dịch từng trang lúc mở lần đầu, không có màn lỗi của chế độ dev. Khi xong sẽ in địa chỉ và danh sách tài khoản. Mở <http://localhost:8080>.

Sửa mã (web hoặc API) trong lúc đang cho dùng thử: Ctrl+C rồi chạy `npm run demo:serve` (build lại và chạy, **giữ nguyên dữ liệu**). Bản build không tự cập nhật theo mã.

Phát triển thì dùng `npm run dev` (`next dev` + `nest start --watch`, có hot reload). Đừng chạy `npm run dev` và `npm run demo`/`demo:serve` cùng lúc (cùng cổng 3000/4000, `nest build` xóa `backend/dist` mà dev đang dùng).

Đặt lại dữ liệu về trạng thái ban đầu (xóa bảng và các khóa Redis của ứng dụng, seed lại; API và web đang chạy thì cứ để nguyên, dự kiến dưới 2 phút). Lịch BullMQ (lưu trữ lớp, nhắc hạn nộp) được giữ, đồng hồ tua của demo tự về giờ thật sau vài giây (`/api/health` có `clockOffsetDays`). Mọi phiên cũ mất: điện thoại đang mở app tự chuyển về trang đăng nhập ở lần gọi API kế tiếp.

```bash
npm run demo:reset
```

## Ghi chú vận hành

- **Giữ một cửa sổ terminal WSL mở** suốt lúc demo hoặc tunnel chạy. Máy ảo WSL tự ngủ khi không còn phiên `wsl.exe` nào, kéo theo Docker, API, web và tunnel cùng dừng.
- Đang chạy bản dùng thử (`npm run demo`): sửa mã xong thì Ctrl+C rồi `npm run demo:serve` để build lại.
- Đang phát triển (`npm run dev`): sửa mã web (`frontend`) xong thì **khởi động lại sạch `next dev`** (Ctrl+C rồi chạy lại), đừng chỉ chờ hot reload: client đang chạy bằng mã cũ sẽ gây lỗi khó hiểu.
- Kéo mã mới về mà có thư mục mới trong `backend/src/migrations`: làm theo [Cập nhật bản đang dùng](#cập-nhật-bản-đang-dùng). `npm run demo` tự chạy migration (nhưng xóa dữ liệu), `npm run demo:serve` thì không.
- Sửa `shared` thì chạy `npm run build:shared` rồi khởi động lại API (API đọc shared qua `dist`).
- Đừng để hai tiến trình `nest start --watch` chạy chồng nhau (làm hỏng `dist`). Nếu `dist` hỏng, xóa `backend/dist` rồi chạy lại.
- API lên lần đầu trên `/mnt/e` mất khoảng 2,5 phút.

## Cập nhật bản đang dùng

Dùng khi mã mới có migration mà muốn giữ dữ liệu. Chạy mọi lệnh ở thư mục gốc dự án **trong WSL**: PowerShell làm hỏng tệp nhị phân khi dùng `>`.

**1. Dừng API** (Ctrl+C ở cửa sổ `npm run demo`, `demo:serve` hoặc `dev`), để không ai đăng bài trong lúc chuyển.

**2. Sao lưu**, để tệp ngoài thư mục mã:

```bash
mkdir -p ~/sao-luu
docker compose exec -T postgres pg_dump -U uttconnect -Fc uttconnect > ~/sao-luu/uttconnect.dump
docker compose exec -T postgres pg_restore --list < ~/sao-luu/uttconnect.dump | grep -c "TABLE DATA"
```

Lệnh cuối in số bảng có trong tệp. Báo lỗi hoặc in 0 thì tệp hỏng: sao lưu lại, đừng làm tiếp. Tệp này chỉ có cơ sở dữ liệu; ảnh và tài liệu nằm trong MinIO, các bước dưới đây không đụng tới.

**3. Lấy mã mới rồi cập nhật** (ghi lại mã commit đang chạy để còn quay lại):

```bash
git rev-parse --short HEAD
git pull
npm install
npm exec -w backend -- prisma migrate deploy
npm run demo:serve
```

Muốn bản demo cũ có thêm bài mẫu ở Cộng đồng thì chạy `npm run build:shared && npm run seed:content -w backend` trước `demo:serve`. Lệnh này chỉ thêm bài mẫu còn thiếu, không đụng bài người dùng đã đăng; chạy lại không nhân đôi.

### Quay lại bản cũ

Lệnh khôi phục **xóa cơ sở dữ liệu hiện tại** rồi dựng lại đúng như lúc sao lưu: mọi thứ người dùng đăng sau lúc đó mất hẳn.

```bash
# dừng API trước
git checkout <mã commit cũ>
npm install
docker compose exec -T postgres pg_restore -U uttconnect -d postgres --clean --if-exists --create -e < ~/sao-luu/uttconnect.dump
npm run demo:serve
```

- Phải có `--create`: chỉ dùng `--clean` thì hỏng, vì bảng mới còn trỏ vào bảng cũ.
- Phải có `-e` (dừng ở lỗi đầu tiên): còn chương trình nào đang nối vào cơ sở dữ liệu thì nó dừng ngay với câu `database "uttconnect" is being accessed by other users` và chưa đổi gì. Dừng chương trình đó rồi chạy lại. Thiếu `-e` thì nó chạy tiếp và đổ lẫn bảng cũ vào cơ sở dữ liệu mới.

### Migration hỏng giữa chừng

`prisma migrate deploy` báo `P3018` là migration đó hỏng. Phần Cộng đồng (`20261224120000_community_posts`) hỏng ở bước nào thì cả tệp trở lại như trước, dữ liệu cũ còn đủ. Nhưng Prisma nhớ lần hỏng đó, nên chạy lại sẽ báo `P3009` cho tới khi gỡ:

1. Đọc dòng `Database error` để biết vì sao hỏng rồi sửa nguyên nhân.
2. Báo cho Prisma là lần đó đã quay lui, rồi chạy lại:

```bash
npm exec -w backend -- prisma migrate resolve --rolled-back 20261224120000_community_posts
npm exec -w backend -- prisma migrate deploy
```

Không sửa được thì làm theo [Quay lại bản cũ](#quay-lại-bản-cũ). Đừng dùng `migrate resolve --applied` (Prisma sẽ tưởng bảng mới đã có) hay `migrate reset` (xóa hết dữ liệu).

Đã thử các bước sao lưu, `migrate deploy`, gỡ migration hỏng và khôi phục ngày 2026-12-25 trên một Postgres tạm, dữ liệu ở ngay trước phần Cộng đồng (127 người dùng, 40 bài học tập, 40 tin rao vặt): cập nhật xong còn đủ 80 bài, khôi phục xong thì số dòng của mọi bảng khớp lúc sao lưu.

## Tunnel (mở link HTTPS cho người dùng thử)

**Trước khi mở tunnel**, đặt mã truy cập của riêng bạn trong `.env` (`DEMO_PASSCODE`, `DEMO_STAFF_PASSCODE`, mỗi mã ít nhất 8 ký tự, khác giá trị mẫu trong `.env.example`) rồi khởi động lại API. Nếu còn giá trị mẫu, `npm run tunnel` in cảnh báo và dừng; còn nếu `APP_ORIGIN` là `https` mà mã yếu thì API khóa đăng nhập demo (báo lỗi tiếng Việt, log cảnh báo lúc khởi động).

```bash
npm run tunnel
```

- Có `NGROK_AUTHTOKEN` và `NGROK_DOMAIN` (tên miền tĩnh miễn phí của ngrok) trong `.env`: script chạy `ngrok http --domain=$NGROK_DOMAIN $PROXY_PORT`. Link cố định nên PWA đã cài không bị hỏng khi khởi động lại.
- Không có: script chạy `cloudflared tunnel --url http://localhost:$PROXY_PORT` (không cần tài khoản, mỗi lần chạy ra một link khác).
- Thiếu cả hai công cụ: script in lệnh cài đặt. Script không tạo tài khoản nào.

**Sau khi có link, đặt `APP_ORIGIN` trong `.env` bằng đúng link đó (ví dụ `APP_ORIGIN=https://ten-cua-ban.ngrok.app`) rồi khởi động lại API.** Khi `APP_ORIGIN` bắt đầu bằng `https`, cookie phiên có thuộc tính `Secure`; để sai thì đăng nhập xong vẫn bị đẩy về `/login`. Manifest và Web Push cũng dùng giá trị này.

Giới hạn đăng nhập sai (10 lần trong 15 phút) tính theo **IP thật của từng người**: tunnel trên máy WSL nối vào Caddy qua mạng Docker riêng `edge` (`PROXY_SUBNET`, mặc định `172.31.250.0/24`); Caddy chỉ tin `X-Forwarded-For` từ dải này và chuyển đúng một IP người dùng cho API, API chỉ tin Caddy. Sau khi kéo bản này về, chạy `docker compose up -d` một lần để Caddy chuyển sang mạng `edge` (Postgres, Redis, MinIO cũng chỉ còn mở trên `127.0.0.1`). Kiểm tra: hai điện thoại đăng nhập sai một lần qua link, rồi `docker compose exec redis redis-cli keys 'demo:ip:*'` phải ra hai IP khác nhau.

Lưu ý bảo mật: link công khai thì ai có link và mã truy cập đều vào được. Chỉ phát mã sinh viên/giảng viên, giữ riêng mã quản trị. Không dùng `DEMO_MODE=true` ở môi trường thật (API từ chối khởi động nếu `NODE_ENV=production` và `DEMO_MODE=true`).

**Thông báo đẩy trên iPhone** chỉ hoạt động khi app đã được thêm vào màn hình chính (iOS 16.4 trở lên). Xem hướng dẫn cài ở [huong-dan-dung-thu.md](huong-dan-dung-thu.md).

## Kiểm thử

Cần Docker đang chạy (kiểm thử API dùng Postgres thật, DB `uttconnect_test`, và Redis DB 1; cấu hình ở `.env.test`).

```bash
npm test            # Jest: gói shared và API (chạy --runInBand)
npm run e2e         # Playwright toàn bộ (cần demo đang chạy hoặc để Playwright tự bật API/web)
npm run e2e -- demo # chỉ kịch bản 7 bước, chạy ở 1280px và 375px
npm run e2e -- smooth # đo độ mượt; chạy riêng, lúc máy không làm việc gì khác
npm run shots       # ảnh các trang chính vào e2e/screenshots/: 375 và 1280px, sáng và tối
```

**Không bao giờ chạy `npm run e2e` vào stack đang có người dùng thử**: các kịch bản e2e ghi thẳng vào CSDL demo (bước 7 lưu trữ lớp KTE1205-01, tua đồng hồ, các bước khác thêm tin, nhóm, danh sách lớp). Chạy `npm run demo:reset` sau mỗi lần chạy e2e để dữ liệu demo sạch.

### Thử trên bộ chạy riêng

Dựng một bản tách hẳn (CSDL, Redis, kho tệp và cổng riêng, dữ liệu demo mới) để bấm thử hoặc chạy e2e mà không đụng bản đang dùng:

```bash
scripts/thu-rieng.sh len          # dựng rồi mở http://localhost:8180
scripts/thu-rieng.sh e2e groups   # chạy e2e trên bộ đó
scripts/thu-rieng.sh xoa          # dừng và xóa hết
```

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

## Biểu tượng PWA

Biểu tượng PWA (chữ "UC" trắng trên nền `#262262`) sinh bằng `npm run icons -w frontend`; kết quả đã nằm sẵn trong `frontend/public/icons`.

## Biến môi trường

Xem `.env.example` (đã chú thích). Các biến chính: `APP_ORIGIN`, `DEMO_MODE`, `DEMO_PASSCODE`, `DEMO_STAFF_PASSCODE`, `PROXY_SUBNET` (mạng Docker của Caddy, cũng là proxy duy nhất API tin; `TRUST_PROXY` ghi đè nếu cần), `NGROK_AUTHTOKEN`, `NGROK_DOMAIN`, `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` (sinh bằng `npx web-push generate-vapid-keys --json` nếu muốn thử thông báo đẩy), `AI_PROVIDER` (mặc định `fake`, không gọi mạng). Không commit `.env` hay khóa thật.
