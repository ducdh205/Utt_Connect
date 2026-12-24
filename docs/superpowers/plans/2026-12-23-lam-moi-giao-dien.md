# Làm mới giao diện: kế hoạch thực hiện

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Trong dự án này, mỗi việc chạy theo skill `nhom-lam-viec` (BA, Dev, Tester).

**Goal:** Giao diện mới từ landing tới mọi trang bên trong: trực quan, chuyển động mượt, chỗ nào chờ cũng có loading.

**Architecture:** Đổi biến màu, phông và các mảnh dùng chung trước, để phần lớn trang đổi theo. Sau đó lần lượt landing, đăng nhập, khung ứng dụng, bảng tin, tin nhắn, lớp học và các trang còn lại. Phần tính toán (hạn nộp, bìa lớp, khối rơi) nằm trong hàm thuần ở `frontend/lib` để thử riêng được.

**Tech Stack:** Next.js 16.5, React 19.3 (`ViewTransition`), Tailwind 4, TanStack Query, Playwright. Không thêm thư viện.

**Spec:** [2026-12-23-lam-moi-giao-dien-design.md](../specs/2026-12-23-lam-moi-giao-dien-design.md) · **Bản mẫu:** [ban-mau.html](../specs/2026-12-23-lam-moi-giao-dien/ban-mau.html)

## Global Constraints

- Chỉ bắt đầu khi phần Hội nhóm đang sửa dở đã được commit. Làm trên nhánh `feat/lam-moi-giao-dien`, tách từ nhánh chứa commit đó.
- Đọc `frontend/AGENTS.md` và hướng dẫn trong `node_modules/next/dist/docs/` trước khi viết mã Next.
- Không đổi API, cơ sở dữ liệu, tính năng. Không dùng logo trường, không dựng lật đật, không đưa thanh điều khiển của bản mẫu vào sản phẩm.
- Giữ mọi `data-testid` và tên nút đang có. Chỉ sửa kiểm thử cũ ở những chỗ kế hoạch này nêu.
- Chữ tiếng Việt, lời thường. Mã màu chỉ nằm trong `globals.css`. Vùng bấm ≥ 44px. Chữ đạt WCAG AA. Không tràn ngang từ 320 đến 1920px.
- Bên trong ứng dụng, cam chỉ có nghĩa "cần bạn": hạn gần, chưa đọc, nút chính. Mục đang chọn là xanh tím.
- Chỉ động `transform` và `opacity` (ngoại lệ: `clip-path` một lần ở nút đăng nhập). `prefers-reduced-motion: reduce` thì mọi thứ đứng sẵn ở vị trí cuối. Không bắt người dùng đợi hiệu ứng.
- Giá trị hình thức và chuyển động nào không ghi ở đây thì lấy đúng trong bản mẫu. Chỗ khác nhau thì theo bản thiết kế.
- Lệnh chạy trong WSL tại `/mnt/e/Utt_Connect`. Kiểm thử trình duyệt chỉ qua `scripts/thu-rieng.sh` (viết tắt **thử** `<tên>` = `scripts/thu-rieng.sh cap-nhat && scripts/thu-rieng.sh e2e <tên> --project=mobile-375`). Không đụng cổng 8080, 3000, 4000 và CSDL `uttconnect`.
- Trước mỗi commit: `npx tsc --noEmit -p frontend` sạch. Commit theo đường dẫn cụ thể.

## Review Focus

- Từ landing bấm Đăng nhập rồi vào: phải thấy bảng tin, không thấy lại landing do trình duyệt còn nhớ trang `/` cũ (Việc 6).
- Chưa đăng nhập mà bấm link bài viết `/?post=ID` từ thông báo: đăng nhập xong phải mở đúng bài đó, không dừng ở landing (Việc 4).
- Vuốt trên các khối ở landing bằng điện thoại: trang vẫn cuộn, không bị khối giữ lại (Việc 5).
- Đang đọc tin cũ mà có tin mới tới: chỗ đang đọc đứng yên (Việc 9).
- Đang có dữ liệu mà làm mới ngầm bị lỗi mạng: giữ dữ liệu cũ, không thay bằng màn lỗi (Việc 3).

---

## Phần 1: Nền tảng

### Việc 1: Màu, chữ, hình khối

**Files:**
- Tạo: `frontend/app/fonts/{hanken-vi,hanken-latin}.woff2`, `frontend/app/fonts/OFL.txt`, `e2e/look.spec.ts`
- Sửa: `frontend/app/globals.css`, `frontend/tailwind.config.ts`, `frontend/app/layout.tsx`, `frontend/components/ui/Card.tsx`, 46 chỗ có `shadow-[0_1px_2px_rgb(0_0_0/0.12)]`, `e2e/shell.spec.ts`

**Produces:**
- Token cũ giữ tên, đổi giá trị theo bảng màu của spec: `brand, accent, ink, line, surface, canvas, muted, hover, brand-soft, on-brand, on-accent`. `info` = màu liên kết (`#4a43b5` / `#a9a4ff`). `bar` = `surface`, `on-bar` = `ink`.
- Token mới: `raised, field, sk, accent-soft, accent-ink, bad, bad-soft, ok, hero`; ô chủ đề `t-study, t-life, t-qa, t-event, t-other` và hình trong ô `…-2`; bìa lớp `cov1, cov2, cov3` và hình trên bìa `…-2`. Giá trị lấy từ biến và lớp `.t1`–`.t5` trong bản mẫu; bìa: `#262262/#3b36a0`, `#1f5c99/#2f6fae`, `#7b2d6b/#944380`.
- `rounded-lg` = 12px (nút, ô nhập), `rounded-2xl` = 16px (thẻ), `rounded-3xl` = 24px (hộp thoại), `shadow-float` (chỉ lớp nổi).
- Biến CSS `--ease-out: cubic-bezier(.2,.8,.2,1)`, `--ease-in: cubic-bezier(.4,0,1,1)`, `--spring` (chép từ bản mẫu), `--t-press: 120ms`, `--t-pop: 200ms`, `--t-page: 320ms`, `--t-morph: 420ms`, `--t-spring: 460ms`.

- [ ] Tạo nhánh `feat/lam-moi-giao-dien`; dựng bộ thử `scripts/thu-rieng.sh len`; chạy `scripts/thu-rieng.sh e2e` một lượt và ghi lại kết quả làm mốc
- [ ] Viết `e2e/look.spec.ts`, thấy hỏng:
  - `/login` sáng: nền `body` là `rgb(242, 242, 248)`; tối (`localStorage['utt-theme'] = 'dark'`): `rgb(17, 16, 26)`
  - phông: `document.fonts` có mặt chữ đã tải, `font-family` tính ra của `body` bắt đầu bằng phông Việt; không có yêu cầu mạng nào ra ngoài `localhost`
  - tương phản: đọc biến CSS ở cả hai chế độ rồi tính, mọi cặp ≥ 4,5: ink, muted, info, bad, ok, accent-ink trên surface và canvas; on-accent trên accent; on-brand trên brand; ink trên năm ô chủ đề; trắng trên sáu màu bìa
- [ ] Sửa `shell.spec.ts` ca 375px: nền thanh trên `rgb(255, 255, 255)`, chữ `rgb(29, 28, 48)`, vẫn cao 56px
- [ ] Phông: lấy hai tệp `*-vietnamese-wght-normal.woff2` và `*-latin-wght-normal.woff2` trong gói npm `@fontsource-variable/hanken-grotesk` (giải nén ở thư mục tạm, không thêm vào `package.json`), kèm giấy phép. Khai báo bằng hai lần `next/font/local`, mỗi lần một `unicode-range` qua `declarations` (chép từ `index.css` của gói), `weight: '100 900'`. Phông Việt đứng trước và phải có `adjustFontFallback: false`; nếu không, phông thế chỗ của nó giành hết chữ Latin
- [ ] Viết token; `themeColor` = màu `surface` mỗi chế độ; thay 46 chỗ bóng: bỏ bóng, `rounded-lg` của thẻ thành `rounded-2xl`; viền ô nhập dùng `field`
- [ ] Khối `prefers-reduced-motion: reduce` trong `globals.css`: `animation-duration`, `animation-delay`, `transition-duration` về 0 cho mọi phần tử và `::view-transition-*`; thêm `::view-transition { pointer-events: none }`
- [ ] **thử** `look shell login` đạt; xem ảnh bảng tin sáng và tối
- [ ] Commit `feat(web): màu, phông và hình khối mới`

### Việc 2: Nút, tab, hộp thoại, bảng thả xuống

**Files:**
- Tạo: `frontend/components/ui/{Button,SlideIn}.tsx`, `frontend/lib/slider.ts`, `e2e/ui.spec.ts`
- Sửa: `frontend/components/ui/{Tabs,Popover,ConfirmDialog,ComposerDialog,ImageGrid}.tsx`, `globals.css`, các tệp có `<dialog>` (`grep -rl "<dialog" frontend`), `safety/SafetyMenu.tsx`, `chat/MessageMenu.tsx`, `community/CommunityView.tsx`, `groups/GroupView.tsx`

**Produces:**
- `Button({ variant?: 'primary'|'outline'|'quiet'|'danger', busy?: boolean, busyLabel?: string, ...ButtonHTMLAttributes })`. Chữ thường và chữ "Đang…" xếp chồng cùng một ô lưới, cái không dùng để `visibility: hidden`, nên nút không đổi cỡ. `busy` thì có vòng xoay, `aria-busy`, `disabled`.
- `useSlider(box: RefObject<HTMLElement>, activeKey: string): CSSProperties`: `transform` và bề rộng của viên trượt nằm dưới phần tử `[aria-selected=true], [aria-current=page]`; tính lại khi đổi cỡ.
- `Tabs` thêm `panelId?: string`, `idPrefix?: string`; vạch dưới màu brand trượt bằng `useSlider`.
- `SlideIn({ id: string, index: number, fade?: boolean, children })`: khi `id` đổi thì nội dung mới trượt vào 16px từ phía `index` lớn hơn hay nhỏ hơn, 300ms. Chỉ là CSS khi vào, `animation-fill-mode: backwards`, không có lớp phủ nên luôn bấm được. `fade` thì chỉ mờ, không `transform`.
- `Popover` thêm `placement?: 'bottom-end'|'right'|'top-start'|'top-end'`. Bảng dùng `position: fixed`, tính theo khung nút và kẹp trong màn hình, để không bị vùng cuộn của menu trái cắt.
- Lớp CSS `modal` (điện thoại trượt từ đáy, máy tính ở giữa) và `menu-pop`. Mở và đóng `<dialog>` bằng `@starting-style` cùng `transition-behavior: allow-discrete`; trình duyệt cũ thì hiện ngay.

- [ ] Viết `e2e/ui.spec.ts`, thấy hỏng:
  - hộp thoại báo cáo bài mở rồi đóng bằng Esc, tiêu điểm về nút đã bấm; ở 375px đáy hộp trùng đáy màn hình, ở 1280px hộp nằm giữa
  - `emulateMedia({ reducedMotion: 'reduce' })`: mở hộp thoại xong `document.getAnimations().length` bằng 0
  - chặn `POST /api/posts` lại 1 giây: bấm Đăng thì nút giữ nguyên bề rộng (lệch < 1px), có `aria-busy="true"`, bấm hai lần liền chỉ có một yêu cầu
  - `/community`: bấm tab thứ ba, trong lúc còn trượt bấm luôn tab thứ hai thì tab thứ hai được chọn
- [ ] Viết các mảnh trên; thay kiểu hộp thoại viết tay bằng lớp `modal`. `ComposerDialog` trên điện thoại vẫn toàn màn hình; trình xem ảnh chỉ mờ vào
- [ ] Nút chính, nút viền có trạng thái chờ ở các tệp vừa sửa chuyển sang `Button`; tên nút giữ nguyên
- [ ] **thử** `ui community groups feed` đạt
- [ ] Commit `feat(web): nút, tab, hộp thoại và bảng thả xuống có chuyển động`

### Việc 3: Chờ, trống, lỗi, tải tệp

**Files:**
- Tạo: `frontend/components/ui/{Loading,EmptyState,LoadError,Announcer}.tsx`, `frontend/lib/announce.ts`, `e2e/loading.spec.ts`
- Sửa: `frontend/components/ui/{Skeleton,ErrorNote,ImageGrid}.tsx`, `frontend/lib/api.ts`, `frontend/app/layout.tsx`, `chat/Composer.tsx`, `feed/{PostComposer,PostList,CommentSection}.tsx`, `market/ListingComposer.tsx`, `documents/UploadDialog.tsx`, `profile/ImageButton.tsx`, `classes/RosterImport.tsx`

**Produces:**
- `Loading({ label: string, children })`: `data-testid="loading"`, `aria-busy="true"`; khung chờ bên trong hiện sau 200ms bằng `animation-delay`; sau 200ms gọi `announce(label)`.
- `announce(text: string)`; `Announcer` là một vùng `aria-live="polite"` duy nhất ở layout gốc. Không dùng `role="status"` cho khung chờ, vì kiểm thử cũ tìm đúng một `status`.
- `EmptyState({ title, hint?, action? })`; `LoadError({ message, onRetry, retrying? })` có hình chấm cam lăn ra, thử lại thì lăn về, nút "Thử lại", `role="alert"`.
- `ErrorNote` đổi sang màu `bad`, vẫn là `<p role="alert">`.
- `apiUpload<T>(path: string, body: FormData, onProgress?: (percent: number) => void): Promise<T>` dùng `XMLHttpRequest`, xử lý lỗi, 401, 403, 404 giống hệt `apiFetch` (tách phần đọc lỗi dùng chung).
- Khung chờ: `CardSkeleton`, `BubbleSkeleton`, `TextSkeleton({ lines })`, giữ `PostSkeleton`, `RowSkeleton`.
- **Quy tắc cho mọi danh sách:** chưa có dữ liệu và đang tải → `Loading`; chưa có dữ liệu và lỗi → `LoadError`; có dữ liệu mà lỗi → giữ dữ liệu, `ErrorNote` nhỏ ở trên; danh sách rỗng → `EmptyState`.

- [ ] Viết `e2e/loading.spec.ts`, thấy hỏng (dùng `page.route`):
  - `GET /api/feed` chậm 1,5 giây: có `loading`, lời báo cho trình đọc màn hình là "Đang tải bảng tin…"; có dữ liệu thì `loading` biến mất
  - `GET /api/feed` trả ngay: khung chờ có `opacity` 0 trong 200ms đầu
  - `GET /api/feed` lỗi 500: thấy "Thử lại"; bỏ chặn rồi bấm thì bài hiện ra
  - bảng tin đang có bài, tải lại bị đứt mạng: bài vẫn còn trên màn hình
  - mạng tải lên 200 KB/giây (CDP `Network.emulateNetworkConditions`), đăng ảnh 1 MB trong bài viết: thấy chữ khớp `/\d+%/`
- [ ] Viết các mảnh trên và áp vào bảng tin, bình luận; đổi mọi chỗ tải tệp (`grep -rn "new FormData" frontend`) sang `apiUpload` có phần trăm; tới 100% mà máy chủ chưa trả lời thì ghi "Đang xử lý…"
- [ ] Ảnh trong `ImageGrid` mờ dần vào khi tải xong. Ảnh đã nằm sẵn trong bộ nhớ (`img.complete` lúc gắn) phải hiện ngay, không kẹt ở trong suốt
- [ ] **thử** `loading feed upload market documents roster profile` đạt
- [ ] Commit `feat(web): khung chờ, trống, lỗi và phần trăm tải tệp`

---

## Phần 2: Trước khi đăng nhập

### Việc 4: Landing, đường vào và nội dung

**Files:**
- Tạo: `frontend/app/gioi-thieu/page.tsx`, `frontend/components/landing/{Hero,DaySection,WhoSection,Closing,WordMark}.tsx`, `frontend/components/landing/content.ts`, `e2e/landing.spec.ts`
- Sửa: `frontend/proxy.ts`, `e2e/login.spec.ts`

**Produces:**
- `proxy.ts`, theo thứ tự: `/gioi-thieu` → chuyển về `/`; có cookie `sid` → đi tiếp; `/` không có `post` → `NextResponse.rewrite('/gioi-thieu')`; còn lại → `/login?next=…` như cũ, gồm cả `/?post=ID`.
- `app/gioi-thieu/page.tsx` khai báo `dynamic = 'force-dynamic'` để trình duyệt không nhớ bản cũ của `/`; `themeColor` là `#262262`.
- `WordMark({ size: 'sm'|'lg' })` là logo chữ "UTT Connect". `content.ts` xuất `FEATURES` (9 mục), `DAY` (5 mốc), `ROLES`.

- [ ] Viết `e2e/landing.spec.ts`, thấy hỏng:
  - chưa đăng nhập mở `/`: địa chỉ vẫn là `/`, có tiêu đề cấp 1 "Cả trường một chỗ", đủ chín nút tính năng, ba tiêu đề "Một ngày ở trường", "Bạn là ai trong lớp?", "Vào học thôi", dòng có chữ "Bản dùng thử"
  - đã đăng nhập mở `/`: thấy tiêu đề "Bảng tin", không có "Cả trường một chỗ"; mở `/gioi-thieu` thì về `/`
  - `/people` khi chưa đăng nhập → `/login?next=%2Fpeople`
  - **`/?post=<id>`** khi chưa đăng nhập → qua `/login` → đăng nhập xong thấy `focused-post`
  - chữ trong trang không chứa "lịch học"
  - bấm "Giảng viên" ở mục "Bạn là ai" thì hiện "Báo một lần, cả lớp nhận"
  - không tràn ngang ở 320, 375, 768, 1024, 1920
- [ ] Sửa ca đầu của `login.spec.ts`: mở `/login` thay cho `/`; các kiểm tra ô nhập, nút giữ nguyên
- [ ] Dựng bốn phần theo bản mẫu, chưa có khối rơi (chín khối xếp lưới) và chưa đổi trời. Chữ lấy từ `FEAT`, `DAY`, `WHO` trong bản mẫu, sửa ba chỗ:
  - mốc 07:00: "Thông báo của lớp và hạn nộp nằm sẵn ở một chỗ. Thầy cô đổi phòng lúc nào, bạn thấy lúc đó.", tiêu đề "Mở máy là biết hôm nay có gì"
  - mục Lịch: "hạn nộp và lịch thi của mọi lớp ở một chỗ."
  - "nhắc trước khi đến hạn" → "nhắc trước 24 giờ"
- [ ] Rà từng câu còn lại với tính năng thật, câu nào không trỏ được tới một màn hình đang có thì bỏ
- [ ] **thử** `landing login` đạt
- [ ] Commit `feat(web): landing page cho người chưa đăng nhập`

### Việc 5: Khối rơi và một ngày đổi màu trời

**Files:**
- Tạo: `frontend/lib/block-sim.ts`, `frontend/components/landing/BlockStage.tsx`, `e2e/ui-logic.spec.ts`
- Sửa: `frontend/components/landing/{Hero,DaySection,WhoSection}.tsx`, `e2e/landing.spec.ts`

**Produces:**
- `interface Block { x; y; r; vx; vy; a; w }` (đều là số), `interface Sim { width; height; blocks: Block[] }`
- `createSim(width: number, height: number, count: number): Sim`, `step(sim: Sim, dt: number): void`, `isResting(sim: Sim, previous: Block[]): boolean`. Công thức lấy từ `initStage` và `step` của bản mẫu; vị trí ban đầu không ngẫu nhiên.

- [ ] Viết ca thử trong `e2e/ui-logic.spec.ts` (nhập thẳng `../frontend/lib/block-sim`, không mở trình duyệt), thấy hỏng: với khung 320×360, 375×420, 1280×420, 1920×520, chạy 1400 bước 1/120 giây thì mọi khối nằm trong khung, hai khối bất kỳ đè nhau < 2px, `isResting` đúng
- [ ] Thêm vào `landing.spec.ts`, thấy hỏng:
  - bấm khối "Chợ" thì dòng giới thiệu chứa "đồ cũ sang tay"
  - khối đứng yên thì ngừng tính: sau 6 giây, `transform` của chín khối không đổi giữa hai lần đọc cách nhau 500ms
  - giảm chuyển động: khối ở vị trí cuối ngay lần vẽ đầu
  - **Vuốt trên khối** (CDP `Input.synthesizeScrollGesture`, bắt đầu giữa một khối, 375px): `scrollY` tăng quá 150px
- [ ] Viết `BlockStage`: chín `<button>`, mỗi khung hình gán `transform` thẳng vào phần tử, không qua state của React. Chuột kéo được; chạm thì chỉ bấm, đặt `touch-action: pan-y`. Khuất màn hoặc đứng yên thì dừng `requestAnimationFrame`
- [ ] `DaySection`: trời, giờ, thẻ đổi theo mốc đang đọc bằng `IntersectionObserver`; năm lớp trời chồng nhau chỉ đổi `opacity`. Nội dung mục 1–4 mờ vào khi cuộn tới; không có JavaScript vẫn đọc được
- [ ] **thử** `landing ui-logic` đạt; so ảnh với bản mẫu ở 375 và 1280, sáng và tối
- [ ] Commit `feat(web): khối tính năng rơi và cảnh một ngày ở landing`

### Việc 6: Đăng nhập và chờ duyệt

**Files:**
- Tạo: `frontend/lib/bloom.ts`, `frontend/components/landing/AccentDot.tsx`
- Sửa: `frontend/app/(auth)/{layout,login/page,pending/page}.tsx`, `frontend/components/landing/{Hero,Closing}.tsx`, `e2e/login.spec.ts`

**Consumes:** `Button`, `WordMark`, `announce`.

**Produces:**
- `AccentDot()`: chấm cam làm dấu nặng, bọc `<ViewTransition name="dau-nang" share="dot" default="none">`. Mỗi trang chỉ có một chấm mang tên này: ở landing là chấm đang nằm trong màn hình.
- `bloom(button: HTMLElement): Promise<void>`: nút co thành chấm rồi loang ra; lớp loang gắn vào `document.body` nên sống qua lần đổi trang, `pointer-events: none`, tự gỡ khi địa chỉ rời `/login` hoặc sau 2 giây. Co và loang tổng 700ms. Giảm chuyển động thì xong ngay.

- [ ] Thêm vào `login.spec.ts`, thấy hỏng:
  - **mở `/`, bấm "Đăng nhập", nhập đúng, vào**: thấy tiêu đề "Bảng tin", không có "Cả trường một chỗ". Sau đó đăng xuất, bấm link "Xem trang giới thiệu" thì thấy landing
  - chặn `POST /api/auth/demo` 1 giây: nút ghi "Đang đăng nhập…", bề rộng không đổi; nhấn Enter hai lần chỉ có một yêu cầu
  - sai mã: lỗi nằm trên nút, email và mã vẫn còn
  - `GET /api/feed` đã được gọi trước khi lớp loang biến mất
  - `/api/auth/config` trả `demo: false`: có đủ hai nút Google, Microsoft đúng tên cũ; trả lỗi 500: có "Thử lại"
  - giảm chuyển động: vào thẳng bảng tin
- [ ] Trang đăng nhập và chờ duyệt theo bản mẫu; trong lúc chưa biết cách đăng nhập nào được bật thì có khung chờ của biểu mẫu
- [ ] Khi API nhận: gọi `router.replace(đích)` và `bloom(nút)` cùng lúc. Link sang landing là `<a href="/">` thường. Nếu ca đầu vẫn ra landing trên bản build thì đổi `router.replace` thành `window.location.replace`, chấp nhận mất đoạn loang mờ dần; không để người dùng rơi lại landing
- [ ] Chờ duyệt: nút Đăng xuất có trạng thái chờ
- [ ] **thử** `login landing loading` đạt
- [ ] Commit `feat(web): trang đăng nhập và chờ duyệt mới`

---

## Phần 3: Khung và bảng tin

### Việc 7: Khung ứng dụng

**Files:**
- Tạo: `frontend/components/shell/{SideNav,AccountMenu,NotificationsPanel}.tsx`, `frontend/components/chat/QuickChat.tsx`
- Sửa: `frontend/components/shell/{AppShell,TopBar,BottomNav,SearchBox,RightRail,nav-items}.tsx|ts`, `chat/{ChatDock,ChatLayout}.tsx`, `feed/NewPostsPill.tsx`, `app/(main)/menu/page.tsx`, `e2e/shell.spec.ts`
- Xóa: `LeftRail.tsx`, `TopBarActions.tsx` (phần điện thoại chuyển vào `TopBar`)

**Produces:**
- `SIDE_NAV: NavItem[]` đúng thứ tự: Bảng tin, Tin nhắn, Lớp học, Hội nhóm, Cộng đồng, Lịch, Chợ, Thông báo, Cài đặt; sau đó `staffShortcuts(role)`. Bỏ `TOP_TABS`.
- `navIndex(pathname: string): number`: vị trí trong `SIDE_NAV`, trang con cộng 0,5 để vào sâu thì trượt tới, quay ra thì trượt lui.
- `AppShell` bọc nội dung bằng `SlideIn id={pathname} index={navIndex(pathname)}`; riêng `/chat` dùng `fade`, vì khung tin trên điện thoại là `position: fixed` và sẽ lệch nếu cha có `transform`.

Quyết định của kế hoạch (muốn đổi thì báo): cột phải chỉ hiện từ **1280px**, vì ở 1024px menu trái đã lấy 248px. Từ 1024 đến 1279px, hạn gần nhất nằm trên đầu bảng tin như điện thoại, người liên hệ ở nút chat nhanh.

- [ ] Sửa `shell.spec.ts`, thấy hỏng:
  - 375px: mục đang mở vẫn `rgb(38, 34, 98)`, bỏ kiểm tra viền cam; `nav-pill` nằm giữa mục đang chọn (lệch < 2px), bấm "Lớp học" thì viên chuyển theo
  - thay ca 1440px và ca "ô tìm kiếm không đè": ở 1024, 1280, 1440 `topbar` ẩn, `side-nav` rộng 248, có navigation "Điều hướng chính" đủ chín mục đúng thứ tự (Thông báo là nút), có ô tìm kiếm; "Bên lề" thấy ở 1280 và 1440, ẩn ở 1024; `main` của bảng tin ≤ 680
  - `admin@demo.test` thấy thêm Kiểm duyệt, Quản trị
  - 1280×600: nút "Tài khoản của bạn" nằm trong màn hình; cuộn menu thì bấm được "Cài đặt"
  - bấm "Thông báo" ở 1024×600: bảng nằm trọn trong màn hình, có link "Xem tất cả thông báo"; Esc thì đóng và tiêu điểm về nút
  - nút `Đoạn chat` có ở `/`, `/market`, không có ở `/chat`; chọn một hội thoại thì `chat-dock` hiện và không đè lên nút
  - ca menu tài khoản và tìm kiếm giữ nguyên
- [ ] Viết `SideNav` cao `100dvh`: đầu (logo, tìm kiếm) và đáy (tài khoản) đứng yên, chỉ khúc giữa cuộn. Hiện hay ẩn thanh trên và menu bằng CSS (`lg:`), không bằng `useIsDesktop`, để không nháy khi mới mở. `data-testid="bell-badge"` chỉ ở thanh trên; ở menu là `side-bell-badge`
- [ ] Tin nhắn và Thông báo có số chưa đọc. Bấm mục nào thì mục đó sáng ngay, không chờ trang tới (`useLinkStatus` của Next, hoặc state đặt lúc bấm)
- [ ] `QuickChat`: nút nổi góc phải dưới, mở lên trên, tám hội thoại gần nhất như bảng cũ. Dời cửa sổ chat nổi sang trái nút này
- [ ] Bỏ mọi `top-14`, `3.5rem` ở máy tính: `ChatLayout` cao `100dvh`, `RightRail` dính từ đỉnh, `NewPostsPill` `lg:top-6`
- [ ] **thử** `shell chat notifications feed` đạt; xem 1024, 1280, 1920
- [ ] Commit `feat(web): menu trái trên máy tính, thanh dưới có viên trượt`

### Việc 8: Bảng tin

**Files:**
- Tạo: `frontend/lib/{due,deadlines}.ts`, `frontend/components/ui/DateBox.tsx`, `frontend/components/feed/{NearestDeadline,PostTint}.tsx`
- Sửa: `feed/{FeedView,PostCard,PostList,ReactionButton,ComposerBox,TopicChips,WelcomeCard,NewPostsPill}.tsx`, `shell/RightRail.tsx`, `e2e/{ui-logic,feed}.spec.ts`

**Produces:**
- `due.ts`: `isDueSoon(dueAt: string, now?: number): boolean` (còn từ 0 đến dưới 72 giờ); `dueLabel(dueAt: string, now?: number): string` ("Đã qua", "Hôm nay", "Ngày mai", "Còn N ngày", tính theo ngày Việt Nam); `nearestDeadline(items: DeadlineDto[], sectionId?: string, now?: number): DeadlineDto | null` (bỏ hạn đã qua); `dayParts(iso: string): { weekday: string; day: number }` (`T2`…`T7`, `CN`, tự tính, không dùng `Intl` vì mỗi trình duyệt viết một kiểu)
- `deadlines.ts`: `useDeadlines()` dùng khóa `['deadlines','mine']` đang có
- `DateBox({ dueAt })`: ô thứ và ngày, dưới 3 ngày thì cam; có chữ đầy đủ cho trình đọc màn hình
- `PostTint({ topic, children })`, `data-testid="post-tint"`

- [ ] Thêm vào `ui-logic.spec.ts`, thấy hỏng: 71 giờ 59 phút → gần; 72 giờ → không; đã qua 1 phút → không, nhãn "Đã qua"; 23:30 hôm nay và 00:30 sáng mai giờ Việt Nam → "Hôm nay", "Ngày mai"; `dayParts('2026-12-24T18:00:00Z')` → `{ weekday: 'T6', day: 25 }`; `nearestDeadline` với danh sách rỗng, toàn hạn đã qua → `null`
- [ ] Thêm vào `feed.spec.ts`, thấy hỏng:
  - `sv1` đăng bài 40 ký tự không ảnh: có `post-tint`; bài 86 ký tự, bài có xuống dòng, bài có ảnh, bài của `gv1`, bài đăng dưới tên trang: không có
  - trả về một hạn còn 1 ngày: ở 375px hạn đó đứng trên ô soạn bài và ô ngày màu cam; ở 1280px chỉ có ở cột phải; trả về rỗng thì không có khối nào
- [ ] Viết mã. Điều kiện ô màu = `big` đang có, cộng `!post.page` và `post.author.role !== 'LECTURER'`
- [ ] Cảm xúc nảy một lần khi chọn, thanh chọn bung ra 200ms; bài mới mờ vào lần đầu, làm mới ngầm thì không chạy lại
- [ ] Giữ nguyên thẻ người mới, nút bài mới, tên nhóm, ghim, chờ duyệt, bản sửa chờ duyệt
- [ ] **thử** `feed ui-logic groups loading` đạt
- [ ] Commit `feat(web): bảng tin mới với hạn gần nhất và ô màu theo chủ đề`

---

## Phần 4: Tin nhắn

### Việc 9: Khung chat

**Files:**
- Tạo: `frontend/components/chat/useMessageMotion.ts`
- Sửa: các tệp trong `frontend/components/chat/`, `app/(main)/chat/**`, `e2e/chat.spec.ts`

**Produces:** `useMessageMotion({ scroller, list, composer, keys: string[], stick: RefObject<boolean> })`; `keys` là `clientId` theo thứ tự đang hiện, gồm cả tin đang gửi.
- Lần đầu mở và khi tải tin cũ: không chạy gì.
- `clientId` mới ở cuối và đang bám đáy: danh sách đẩy lên bằng `translateY`; tin của mình bay từ ô nhập, tin người khác mờ vào; 320ms.
- Tin đang gửi thành tin đã gửi giữ nguyên `clientId`, nên không chạy lại.

- [ ] Thêm vào `chat.spec.ts`, thấy hỏng:
  - gửi liền hai tin: mỗi tin hiện đúng một lần, đúng thứ tự, ô nhập trống và gõ tiếp được ngay sau tin đầu
  - **đang kéo lên đọc tin cũ, người kia gửi tin mới**: `scrollTop` không đổi (lệch < 2px)
  - tải tin cũ hơn: tin đang đọc đứng yên trên màn hình (lệch < 4px)
  - mất mạng khi gửi: "đang gửi…"; API từ chối: có "Thử lại" và "Xóa"
  - giảm chuyển động: gửi tin xong `document.getAnimations().length` bằng 0
- [ ] Viết `useMessageMotion` bằng Web Animations API trên một lớp bọc bên trong vùng cuộn; giữ cách tính vị trí cuộn đang có trong `Thread.tsx`
- [ ] Áp hình thức mới cho danh sách hội thoại, bong bóng, ô soạn, thông tin, bình chọn, ghi âm, cửa sổ nổi. Khung chờ: `RowSkeleton` cho danh sách, `BubbleSkeleton` cho khung tin
- [ ] **thử** `chat class-leader shell` đạt; Tester thử tay hai người nhắn qua lại, cả ở cửa sổ nổi
- [ ] Commit `feat(web): tin nhắn mới, tin bay lên từ ô nhập`

---

## Phần 5: Lớp học và các trang còn lại

### Việc 10: Lớp học

**Files:**
- Tạo: `frontend/lib/{class-look,sections}.ts`, `frontend/components/classes/{ClassCover,ClassCard}.tsx`
- Sửa: `app/(main)/classes/page.tsx`, `app/(main)/classes/[id]/page.tsx`, `components/classes/*.tsx`, `community/CommunityView.tsx` (khóa `['sections']`), `e2e/{ui-logic,class-tools,notifications}.spec.ts`

**Produces:**
- `classLook(courseCode: string, sectionCode: string): { cover: 1|2|3; shape: 'rang'|'hoa'|'vuong' }`, băm từ hai mã, luôn ra cùng kết quả
- `sections.ts`: `useSections()` khóa `['sections']`; `useSection(id)` khóa `['sections', id]`, `placeholderData` lấy từ danh sách nếu có; `useSectionMembers(id)`
- `ClassCover({ section, size: 'card'|'page' })` bọc `<ViewTransition name={'lop-' + id} share="morph" default="none">`

- [ ] Thêm vào `ui-logic.spec.ts`, thấy hỏng: `classLook` ổn định; với 60 mã khác nhau, đủ ba màu và ba hình
- [ ] Thêm vào `class-tools.spec.ts`, thấy hỏng:
  - tab đúng thứ tự Thông báo, Hạn nộp, Trò chuyện, Tài liệu, Thành viên, Nhóm; mở lớp không có `?tab` thì chọn Thông báo; `?tab=chat` vẫn mở Trò chuyện
  - thẻ lớp có hạn gần nhất đúng lớp đó; lớp không có hạn thì ghi "Chưa có hạn nộp"
  - `GET /api/sections/:id` chậm 1 giây: bấm thẻ thì tên lớp hiện ngay ở trang mới; mở thẳng bằng địa chỉ thì có `loading` rồi mới có tên
  - từ trang lớp bấm "Về danh sách lớp" thì thấy lại danh sách ngay, không qua khung chờ
  - `gv1` thêm hạn nộp xong, sang `/calendar` thấy hạn đó
- [ ] Viết mã; đổi `fetch` trong `useEffect` của các tab lớp sang `useQuery`, thêm hạn thì làm mới khóa `['deadlines']`. Bìa nở 420ms
- [ ] Giữ `course-link`, nút Kết thúc môn, Mở lại, `closing-banner`, `archived-banner`, câu cảnh báo 14 ngày
- [ ] **thử** `class-tools class-leader notifications roster ui-logic` đạt; chạy `scripts/thu-rieng.sh e2e demo` (cả hai cỡ màn hình), xong thì `scripts/thu-rieng.sh len` để có lại dữ liệu sạch, vì `demo` lưu trữ một lớp
- [ ] Commit `feat(web): lớp học có bìa, hạn gần nhất và thứ tự tab mới`

### Việc 11: Môn học, tài liệu, hỏi đáp, trợ lý, lịch, chợ

**Files:** `app/(main)/{courses/[id],calendar,market,market/[id]}/page.tsx`, `components/{documents,learning,ai,market}/*.tsx`, `classes/DeadlineList.tsx`, `e2e/loading.spec.ts`

- [ ] Thêm vào `loading.spec.ts` một bảng ca chạy lần lượt, thấy hỏng. Mỗi dòng gồm trang, API, câu báo; mỗi ca chặn API 1 giây thì có `loading`, trả 500 thì có "Thử lại" và bấm thì hiện nội dung: `/calendar`, `/market`, `/market/:id`, `/courses/:id?tab=documents`, tab hỏi đáp, một câu hỏi, tab kinh nghiệm
- [ ] Đổi `fetch` trong `useEffect` sang `useQuery` ở các tệp trên; áp quy tắc bốn trạng thái của Việc 3
- [ ] Hạn nộp ở `DeadlineItem`, lịch, cột phải đều dùng `DateBox`
- [ ] Trợ lý AI: lúc chờ có khung chờ câu trả lời, nút "Đang tìm…"; nguồn và số trang giữ nguyên
- [ ] **thử** `loading documents learning assistant market class-tools` đạt
- [ ] Commit `feat(web): môn học, tài liệu, hỏi đáp, lịch và chợ theo giao diện mới`

### Việc 12: Hội nhóm, cộng đồng, cá nhân, quản trị và rà chỗ chờ

**Files:** `app/(main)/{groups,groups/[id],community,people,search,notifications,pages/[id],u/[id],settings,menu,moderation,admin}/page.tsx`, `components/{groups,community,search,notifications,pages,profile,settings,safety,moderation,admin}/*.tsx`, `e2e/loading.spec.ts`

- [ ] Thêm vào bảng ca của `loading.spec.ts`, thấy hỏng: `/groups`, `/groups/:id`, `/community`, `/people`, `/search?q=an`, `/notifications`, `/u/:id`, `/pages/:id`, `/settings` (danh sách đã chặn), `/moderation`, `/admin`
- [ ] Áp hình thức mới, giữ bố cục. Kiểm duyệt và Quản trị không có ô màu, không nảy
- [ ] Giải tán nhóm: giữ nguyên câu cảnh báo mất hẳn những gì và bước gõ lại tên nhóm
- [ ] Rà màu cam: `grep -rnE "(bg|border|text)-accent" frontend/app frontend/components`, chỗ nào không phải hạn gần, chưa đọc hay nút chính thì đổi sang brand hoặc màu trung tính
- [ ] Rà chỗ chờ: `grep -rnE "Đang tải\.\.\." frontend/app frontend/components` không còn dòng nào; các `Suspense fallback` đều là khung chờ của trang đó
- [ ] **thử** `loading groups community profile pages moderation notifications login` đạt
- [ ] Commit `feat(web): các trang còn lại theo giao diện mới, hết chỗ chờ trơ chữ`

---

## Phần 6: Kiểm chứng và tài liệu

### Việc 13: Kiểm chứng cả bộ

**Files:** tạo `e2e/{responsive,smooth}.spec.ts`; sửa `e2e/shots.spec.ts`, `huongdansudung/images/*`, `huongdansudung/*.md`, `huongdansudung/_script/*.spec.ts`, `README.md`, mục 5 của `docs/superpowers/specs/2026-12-08-utt-connect-design.md`

- [ ] `responsive.spec.ts`: mọi trang, ở 320, 375, 768, 1024, 1280, 1920, `scrollWidth` không vượt `clientWidth`; thêm một ca ở 375px với cỡ chữ gốc 200%, và một ca với tên người, tên lớp, tên nhóm dài 100 ký tự không dấu cách
- [ ] `smooth.spec.ts`: CPU chậm 4 lần (CDP `Emulation.setCPUThrottlingRate`), đo khoảng cách khung hình khi cuộn hết landing, mở lớp, gửi tin: 95% ≤ 17ms. Chạy ba lần lấy lần giữa. Không đạt thì tìm nguyên nhân và sửa, không nới mức
- [ ] `shots.spec.ts` chụp thêm landing, chờ duyệt, hội nhóm, thông báo, trang cá nhân, mỗi trang bốn ảnh (375 và 1280, sáng và tối). Điều phối và BA xem từng ảnh, đối chiếu với bản mẫu
- [ ] Chạy đủ: `npm test`, `npx tsc --noEmit -p frontend`, `scripts/thu-rieng.sh len`, `scripts/thu-rieng.sh e2e`. Tất cả đạt, không ít ca đạt hơn mốc ở Việc 1
- [ ] Bàn phím: đi hết landing, đăng nhập, menu trái, bảng thông báo, một hộp thoại chỉ bằng Tab, Enter, Esc; luôn thấy viền tiêu điểm
- [ ] **Chủ dự án mở giúp trên một điện thoại Android và một iPhone thật:** landing, đăng nhập, bảng tin, gửi tin, mở lớp. Trước khi có kết quả này thì báo rõ là chưa thử trên Safari
- [ ] Chụp lại ảnh trong `huongdansudung/`: chạy `_script` với `baseURL` trỏ vào `http://localhost:8180`, sửa chỗ khoanh đỏ và câu chữ theo menu mới, dựng lại docx bằng lệnh trong `huongdansudung/README.md`
- [ ] Cập nhật README (landing, `components/landing`, phông) và mục màu của bản thiết kế 2026-12-08
- [ ] Commit `docs: ảnh và tài liệu theo giao diện mới` (kiểm thử đi kèm commit `test(web): không tràn ngang và độ mượt`)
