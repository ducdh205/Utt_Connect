# UTT Connect: Kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Xây bản demo đủ tính năng của mạng xã hội nội bộ UTT, cho sinh viên và giảng viên dùng thử trên điện thoại qua link HTTPS.

**Architecture:** Monorepo npm workspaces gồm: API NestJS chia module (REST và Socket.IO, tiền tố `/api`), web Next.js App Router dạng PWA, và gói `packages/shared` chứa kiểu dữ liệu dùng chung. PostgreSQL, Redis, MinIO và proxy Caddy chạy bằng Docker Compose trong WSL. Proxy gộp web, API và socket về cùng một địa chỉ `:8080`, tunnel trỏ vào địa chỉ đó.

**Tech Stack:** TypeScript, Node 24, NestJS 11, Prisma, PostgreSQL 17 + pgvector, Redis 7, BullMQ, Socket.IO, MinIO, Next.js 15, Tailwind CSS, TanStack Query, exceljs, file-type, jose, web-push, Jest + Supertest, Playwright.

**Spec:** [utt-connect-plan.md](../../../utt-connect-plan.md) (mục 1–8) và [2026-12-08-utt-connect-design.md](../specs/2026-12-08-utt-connect-design.md). Hai tệp mâu thuẫn thì theo tệp design. Người thực hiện phải đọc cả hai trước khi làm. Kế hoạch này không chép lại bảng dữ liệu (mục 5 của plan gốc) hay quy tắc nghiệp vụ, chỉ ghi các quyết định thêm.

## Cách làm

- **Mọi lệnh chạy trong WSL**, tại `/mnt/e/Utt_Connect`. Từ Windows thì gọi: `wsl -e bash -lc "cd /mnt/e/Utt_Connect && <lệnh>"`.
- Mỗi việc làm theo vòng: viết kiểm thử → chạy thấy lỗi → viết mã → chạy thấy đạt → tick checkbox → commit `feat(<module>): ...`.
- Kiểm thử API: Jest, đặt ở `apps/api/test/<module>.spec.ts`, chạy với Postgres thật (DB `uttconnect_test`) và Redis DB 1, dùng `--runInBand`. E2E: Playwright, đặt ở `e2e/`.
- Hết mỗi chặng thì dừng lại: chạy `npm test && npm run e2e && npm run shots`, rồi báo người dùng xem ảnh chụp 375px trong `e2e/screenshots/`.
- Muốn làm tiếp phần dở dang: tìm checkbox đầu tiên chưa tick và đối chiếu với `git log`.
- Trả lời người dùng bằng tiếng Việt.

## Global Constraints

- Node `>=24` (`engines`). Mọi cổng đọc từ `.env`, mặc định: PG `5432`, Redis `6379`, MinIO `9000/9001`, API `4000`, Web `3000`, proxy `8080`. Compose project tên `uttconnect`.
- `.gitattributes`: `* text=auto eol=lf`. Web chạy với `WATCHPACK_POLLING=true`. API watch dùng polling.
- Mọi kiểm tra quyền làm ở API và socket.
- Lỗi trả về dạng `{code, message}`, `message` viết bằng tiếng Việt. Mã HTTP: 401 chưa đăng nhập, 403 thiếu quyền, 404 không thấy, 409 sai trạng thái, 422 dữ liệu sai, 429 quá số lần.
- Danh sách trả về dạng `{items, nextCursor}`.
- Lưu thời gian theo UTC, hiển thị và tính giờ yên lặng theo `Asia/Ho_Chi_Minh`.
- Phiên đăng nhập: cookie `sid` httpOnly, `SameSite=Lax`, `Secure` khi `APP_ORIGIN` bắt đầu bằng `https`. Phiên lưu trong Redis key `sess:<sid>`, sống 30 ngày. Không lưu token vào localStorage.
- `DEMO_MODE=true` mới bật đăng nhập thử. API không chịu khởi động khi `NODE_ENV=production` và `DEMO_MODE=true` cùng bật. Đăng nhập demo cần `DEMO_PASSCODE` (sinh viên, giảng viên) hoặc `DEMO_STAFF_PASSCODE` (admin, mod). Mỗi IP thử tối đa 10 lần trong 15 phút.
- Giữ nguyên tên biến môi trường: `LECTURER_GOOGLE_DOMAIN`, `STUDENT_MS_TENANT_ID`, `GOOGLE_CLIENT_ID/SECRET`, `MS_CLIENT_ID/SECRET`, `APP_ORIGIN`, `VAPID_PUBLIC_KEY/PRIVATE_KEY/SUBJECT`, `AI_PROVIDER` (mặc định `fake`), `NGROK_AUTHTOKEN`, `NGROK_DOMAIN`.
- Dữ liệu demo hoàn toàn giả, email đuôi `@demo.test`. Không commit `.env` hay khóa thật.
- Giao diện tiếng Việt, làm cho màn 375px trước, chỉ có chế độ sáng. Không dùng logo trường, chỉ dùng chữ "UTT Connect".
- Màu lấy từ token Tailwind: `brand #262262`, `accent #f79421`, `info #477CBF`, `ink #3e3e3e`, `line #ccc`, `surface #fff`, `canvas #f5f5f5`, `muted #666`. Không viết mã màu cứng trong component. Nút cam dùng chữ `brand`. Bong bóng tin của mình nền `brand`, chữ trắng. Màu `info` chỉ dùng cho link có gạch chân, chữ từ 18px trở lên hoặc biểu tượng. Vùng bấm tối thiểu 44px, chữ thân bài 16px.
- Tệp tải lên tối đa 50 MB. Kiểm tra loại tệp theo nội dung, không theo đuôi.
- Module chỉ gọi nhau qua service đã export, không truy vấn bảng của module khác.

## Review Focus

Năm lỗi dễ gặp, ngoài năm lỗi trong mục 3 của plan gốc (năm lỗi đó vẫn có kiểm thử ở Việc 2, 3 và 4):

1. **Qua tunnel HTTPS, cookie không được đặt** vì proxy không báo đúng giao thức → đăng nhập xong vẫn bị đẩy về `/login`. (Việc 2: kiểm thử `X-Forwarded-Proto: https` → cookie có `Secure`.)
2. **Tệp 40 MB qua Caddy bị cắt** hoặc bị proxy từ chối trước khi tới API → người dùng thấy lỗi lạ, không có `message` tiếng Việt. (Việc 4A: tải 40 MB qua `:8080` thành công; 51 MB thì nhận 422 có `message`.)
3. **Giờ yên lặng tính theo UTC thay vì giờ Việt Nam** → 22:00 ở VN là 15:00 UTC, thông báo vẫn đẩy lúc nửa đêm. (Việc 9: `now = 2026-12-08T16:30:00Z` (23:30 VN), giờ yên lặng 22:00–06:00 → không đẩy.)
4. **Tên trong Excel ở dạng Unicode tổ hợp (NFD)**, ví dụ dán từ PDF → tìm `duc` không ra, hoặc tạo ra hai người trùng tên khác byte. (Việc 1: `toSearch` nhận được NFD. Việc 3: tên lưu ở dạng NFC.)
5. **Phiên hết hạn khi socket đang nối** → socket vẫn nhận tin của người đã đăng xuất. (Việc 4B: đăng xuất → socket của phiên đó bị ngắt.)

---

## Bản đồ tệp

```
.gitattributes .gitignore .env.example package.json  docker-compose.yml
infra/Caddyfile                         proxy :8080 → /api,/socket.io → api:4000; còn lại → web:3000
scripts/demo.ts scripts/tunnel.sh
packages/shared/src/  enums.ts  errors.ts (ErrorCode)  events.ts (tên sự kiện socket)  search.ts (toSearch)  dto/*.ts
apps/api/
  prisma/schema.prisma  prisma/seed.ts  prisma/seed-data.ts
  src/main.ts  src/app.module.ts  src/config/env.ts
  src/common/  prisma.service.ts storage.service.ts clock.ts errors.ts(AppError, filter) pagination.ts
               guards/{auth.guard.ts,roles.guard.ts} decorators/{public,roles,current-user}.ts health.controller.ts
  src/<module>/  <module>.module.ts  *.controller.ts  *.service.ts  dto/
  test/  helpers.ts  factories.ts  setup.ts  <module>.spec.ts  fixtures/
apps/web/
  app/(auth)/login, pending   app/(main)/… các trang mục 5 plan gốc
  components/shell/{TopBar,BottomNav,SideNav,AppShell}.tsx  components/ui/*
  lib/{api.ts,socket.ts,outbox.ts,time.ts}  public/{manifest.webmanifest,sw.js,icons/}
  tailwind.config.ts
e2e/  playwright.config.ts  *.spec.ts  shots.spec.ts  screenshots/
```

**Công cụ kiểm thử dùng chung** (tạo ở Việc 1, bổ sung dần), đặt trong `apps/api/test/helpers.ts` và `factories.ts`:
- `bootApp(env?: Record<string,string>): Promise<Ctx>`. `Ctx = {app, prisma, http(): supertest.Agent, clock: FakeClock, close()}`
- `resetDb(prisma)`: `TRUNCATE ... CASCADE` mọi bảng, gọi trong `beforeEach`.
- `loginAs(ctx, email): Promise<supertest.Agent>`: gọi `POST /api/auth/demo` với passcode test, trả về agent đã có cookie. Có từ Việc 2.
- `socketAs(ctx, agent): Promise<ClientSocket>`. Có từ Việc 4B.
- `f.user({role?, email?, name?, studentCode?, status?})`, `f.section({lecturerId, courseId?, status?})`, `f.enroll(userId, sectionId, {isLeader?, status?})`. Có từ Việc 1, Việc 3 hoàn thiện.

---

## CHẶNG A: NỀN TẢNG

### Task 1 (Việc 1): Khung dự án, hạ tầng, giao diện khung

**Files:**
- Create: toàn bộ tệp gốc trong bản đồ, `apps/api/prisma/schema.prisma` (đủ mọi bảng ở mục 5 plan gốc, cộng `PushSubscription(userId, endpoint unique, p256dh, auth)` và `Session` không cần vì phiên nằm trong Redis), `prisma/seed.ts`, `src/common/*`, `src/config/env.ts`, `packages/shared/src/*`, `apps/web` (layout, shell, token màu, trang `/` tạm)
- Test: `apps/api/test/health.spec.ts`, `apps/api/test/seed.spec.ts`, `packages/shared/test/search.spec.ts`, `e2e/shell.spec.ts`

**Interfaces:**
- Produces:
  - `PrismaService`
  - `StorageService.put(key: string, buf: Buffer, mime: string): Promise<void>`, `signedUrl(key: string): Promise<string>` (hết hạn sau 300 giây), `remove(key): Promise<void>`
  - `CLOCK` token, `interface Clock { now(): Date }`
  - `AppError(status: 401|403|404|409|422|429, code: ErrorCode, message: string)`, kèm filter toàn cục trả `{code, message}`
  - `toSearch(s: string): string`: chuyển về NFC rồi lowercase, bỏ dấu (NFD và bỏ `\p{M}`), `đ→d`, gộp khoảng trắng
  - `paginate<T>(rows: T[], limit: number, cursorOf: (t: T) => string): {items: T[], nextCursor: string|null}`
  - `loadEnv(): Env`: đọc env bằng zod
  - Web: `apiFetch<T>(path: string, init?): Promise<T>` ném `ApiError{status, code, message}`; `<AppShell>` gồm TopBar, BottomNav (5 mục), SideNav (≥1024px)

- [ ] **Bước 1: Khởi tạo repo**
  `git init`, tạo `.gitattributes`, `.gitignore` (`node_modules`, `.env`, `.next`, `dist`, `e2e/screenshots`), root `package.json` với `workspaces: ["apps/*","packages/*","e2e"]` và các script `dev`, `test`, `e2e`, `shots`, `demo`, `tunnel`. Commit tài liệu: `git add utt-connect-plan.md docs && git commit -m "docs: kế hoạch và thiết kế UTT Connect"`. Đồng thời chép `utt-connect-plan.md` sang `docs/plan.md` theo mục 0.1 của plan gốc.

- [ ] **Bước 2: Hạ tầng**
  `docker-compose.yml` gồm `postgres` (`pgvector/pgvector:pg17`, init script tạo DB `uttconnect` và `uttconnect_test`, bật extension `vector` và `unaccent`), `redis:7`, `minio`, `proxy` (`caddy:2.8`, mount `infra/Caddyfile`, map `${PROXY_PORT}:8080`, dùng `host.docker.internal:host-gateway` để chuyển vào API và web chạy trên máy). Caddyfile: `request_body { max_size 60MB }`, `handle /api/* /socket.io/*` → `reverse_proxy host.docker.internal:{$API_PORT}`, còn lại → web.
  Chạy: `docker compose up -d && docker compose ps` → cả 4 dịch vụ ở trạng thái `running`.

- [ ] **Bước 3: Viết kiểm thử lỗi**

```ts
// packages/shared/test/search.spec.ts
expect(toSearch('Đinh Hoàng Đức')).toBe('dinh hoang duc');
expect(toSearch('Đinh Hoàng Đức'.normalize('NFD'))).toBe('dinh hoang duc');
expect(toSearch('  NGUYỄN   Văn  A ')).toBe('nguyen van a');

// apps/api/test/seed.spec.ts
it('seed hai lần vẫn đúng 120 sinh viên', async () => {
  await runSeed(prisma); await runSeed(prisma);
  expect(await prisma.user.count({ where: { role: 'STUDENT' } })).toBe(120);
  expect(await prisma.classSection.count()).toBe(8);
  // sv1 và sv2 cùng một lớp do gv1 dạy
});

// apps/api/test/health.spec.ts
it('200 khi DB và Redis chạy', ...)            // GET /api/health → 200 {db:'ok', redis:'ok'}
it('503 khi Redis tắt', ...)                    // bootApp({REDIS_URL:'redis://127.0.0.1:1'}) → 503
it('503 khi DB tắt', ...)                       // bootApp({DATABASE_URL: cổng 1}) → 503
it('lỗi có dạng {code,message} tiếng Việt', ...) // GET /api/khong-co → 404, body.code==='NOT_FOUND'
```

- [ ] **Bước 4: Chạy, thấy lỗi.** `npm test -w packages/shared && npm test -w apps/api -- health seed` → FAIL (chưa có module).

- [ ] **Bước 5: Viết mã cho tới khi đạt**
  - Schema: theo mục 5 plan gốc. Thêm `@@index([conversationId, createdAt])` cho Message, `@@index([createdAt, id])` cho Post. `DocumentChunk.embedding` khai báo `Unsupported("vector(384)")`. `User.nameSearch` tự tính bằng `toSearch(name)` ở mọi chỗ ghi.
  - `prisma/seed.ts` export `runSeed(prisma)`. Seed dùng upsert theo khóa tự nhiên (email, mã môn, mã lớp) và `faker.seed(2026)` với locale `vi`. Tạo đúng số lượng ở Việc 1 plan gốc. Tài khoản: `admin@`, `mod@`, `gv1@`–`gv5@`, `sv1@`–`sv120@demo.test`. Seed chưa tạo Conversation, phần đó do Việc 4A sinh ra khi áp dụng danh sách lớp.
  - `main.ts`: `setGlobalPrefix('api')`, `app.set('trust proxy', 1)`, `cookie-parser`.
  - Jest `globalSetup`: chạy `prisma migrate reset --force --skip-seed` trên `uttconnect_test`. Tệp `.env.test` được commit (chỉ chứa giá trị giả).

- [ ] **Bước 6: Giao diện khung**
  Tailwind token theo Global Constraints. Font hệ thống (`system-ui`, hỗ trợ tiếng Việt). Mobile: `TopBar` nền `brand` cao 56px; `BottomNav` nền `surface`, 5 mục Bảng tin `/`, Tin nhắn `/chat`, Lớp học `/classes`, Chợ `/market`, Cá nhân `/settings`, mục đang chọn màu `accent`, có padding `safe-area-inset-bottom`. Từ 1024px: `SideNav` nền `brand`, nội dung giữa rộng tối đa 680px.
  E2E `e2e/shell.spec.ts`: ở 375px thấy 5 mục thanh dưới và không thấy SideNav; ở 1280px thì ngược lại. `getComputedStyle(topbar).backgroundColor === 'rgb(38, 34, 98)'`.

- [ ] **Bước 7: Chạy, thấy đạt.** `npm test && npm run e2e -- shell` → PASS. Kiểm tra `curl -s localhost:8080/api/health` → `{"db":"ok","redis":"ok"}`.

- [ ] **Bước 8: Commit** `feat(core): khung monorepo, hạ tầng docker, schema, seed, giao diện khung`

### Task 2 (Việc 2): Đăng nhập và phân quyền

**Files:**
- Create: `src/auth/{auth.module,auth.controller,auth.service,identity-keys,session.service,demo-login.service}.ts`, `src/users/{users.module,users.controller,users.service}.ts`, `src/common/guards/*`, `src/common/decorators/*`; web `app/(auth)/login`, `app/(auth)/pending`, `app/(main)/settings`, `app/(main)/u/[id]`
- Test: `apps/api/test/auth.spec.ts`, `apps/api/test/users.spec.ts`, `apps/api/test/fixtures/keys.ts`

**Interfaces:**
- Consumes: `PrismaService`, `AppError`, `loadEnv`
- Produces:
  - `AuthService.verifyIdentity(provider: 'google'|'microsoft', idToken: string, expectedNonce: string): Promise<User>`. Có thêm tham số nonce so với plan gốc, vì phải kiểm tra `nonce`.
  - `IDENTITY_KEYS` token, `interface IdentityKeys { resolve(provider): JWTVerifyGetKey }`. Mặc định dùng `createRemoteJWKSet`; kiểm thử thay bằng khóa cục bộ.
  - Route: `GET /api/auth/:provider/start` (lưu state và nonce vào Redis 10 phút), `GET /api/auth/:provider/callback`, `POST /api/auth/demo {email, passcode}`, `POST /api/auth/logout`, `GET /api/me`
  - `SessionService.create(userId): Promise<string>`, `get(sid): Promise<SessionUser|null>`, `destroyAllFor(userId)`, `destroy(sid)`. `SessionUser = {id, role, status, sid}`
  - `AuthGuard` (toàn cục; `@Public()` để bỏ qua; user `PENDING` chỉ gọi được `/api/me` và `/api/auth/logout`), `@Roles(...roles: Role[])`, `@CurrentUser(): SessionUser`
  - `UsersService.canMessage(fromId, toId): Promise<boolean>`, `findById(id)`, `updateSettings(id, {messagePolicy?, profilePolicy?, quietFrom?, quietTo?})` (giờ dạng `"HH:mm"`, theo giờ VN)
  - Port `SECTION_RELATIONS` gồm `{ sharesSection(a, b): Promise<boolean>; teachesStudent(lecturerId, studentId): Promise<boolean> }`. Việc 2 đăng ký bản mặc định luôn trả `false`, Việc 3 thay bằng `ClassesService`.
  - Sự kiện `auth.logout {userId, sid}` (dùng `@nestjs/event-emitter`)

- [ ] **Bước 1: Viết kiểm thử lỗi**

```ts
// auth.spec.ts: signToken(provider, claims) tự ký bằng khóa trong fixtures/keys.ts
it('Google thiếu hd → 403')                          // verifyIdentity rejects AppError 403
it('Google sai hd → 403')
it('Google email_verified=false → 403')
it('Microsoft sai tid → 403 kể cả email là email trường')
it('Sinh viên vào bằng Google → 403')                 // hd đúng, email trùng sv1 (STUDENT)
it('Giảng viên vào bằng Microsoft → 403')
it('sai aud/iss/exp/nonce/chữ ký → 401')              // năm trường hợp, dùng it.each
it('Microsoft lần đầu khớp preferred_username, lần sau theo oid')
                                                      // lần 2 đổi preferred_username, vẫn ra cùng user
it('đúng tổ chức nhưng ngoài danh sách → PENDING')    // user.status==='PENDING'; GET /api/classes → 403; GET /api/me → 200
it('STUDENT gọi API ADMIN → 403')                     // GET /api/admin/stats
it('DEMO_MODE=false → POST /api/auth/demo 404')
it('production + DEMO_MODE → không khởi động')        // expect(bootApp({NODE_ENV:'production',DEMO_MODE:'true'})).rejects
it('demo sai passcode → 401')
it('passcode sinh viên vào admin@ → 401')             // admin@ cần DEMO_STAFF_PASSCODE
it('lần thử thứ 11 trong 15 phút → 429')
it('X-Forwarded-Proto https + APP_ORIGIN https → cookie có Secure, HttpOnly, SameSite=Lax')
it('logout → cookie cũ gọi /api/me → 401')

// users.spec.ts
it('messagePolicy NOBODY → canMessage false')
it('EVERYONE → true')
it('cập nhật quietFrom "25:00" → 422')
```

- [ ] **Bước 2: Chạy, thấy lỗi.** `npm test -w apps/api -- auth users` → FAIL
- [ ] **Bước 3: Viết mã**
  - Dùng `jose.jwtVerify` với `audience`, `issuer` (Google: `https://accounts.google.com`; Microsoft: `https://login.microsoftonline.com/${STUDENT_MS_TENANT_ID}/v2.0`), rồi so `nonce`.
  - Khớp Microsoft: tìm theo `provider='microsoft' AND providerSubject=oid`. Không có thì tìm theo `email = lower(preferred_username)`, `role=STUDENT`, `providerSubject IS NULL`, rồi gán `oid`. Không bao giờ đọc claim `email`.
  - Rate limit: Redis `INCR demo:ip:<ip>` kèm `EXPIRE 900`.
  - `canMessage`: chưa xét chặn ở việc này (Việc 8 thêm vào). Quy tắc CLASSMATES dùng port `SECTION_RELATIONS`.
- [ ] **Bước 4: Web**
  - `/login` khi `DEMO_MODE`: ô email, ô mã truy cập, nút "Đăng nhập" (nền `accent`, chữ `brand`), dòng cảnh báo trong design 6.2. Khi không phải `DEMO_MODE`: hai nút "Giảng viên: đăng nhập Google" và "Sinh viên: đăng nhập Microsoft".
  - `/pending`: báo tài khoản đang chờ duyệt.
  - `/settings`: chọn messagePolicy và profilePolicy, đặt giờ yên lặng, đăng xuất.
  - `/u/[id]`: tên, vai trò, khoa.
  - Middleware Next: không có cookie `sid` thì chuyển về `/login`.
  - E2E `e2e/login.spec.ts`: `sv1` đăng nhập bằng passcode rồi vào `/`; sai mã thì thấy thông báo lỗi tiếng Việt.
- [ ] **Bước 5: Chạy, thấy đạt.** `npm test -w apps/api -- auth users && npm run e2e -- login` → PASS
- [ ] **Bước 6: Commit** `feat(auth): đăng nhập Google/Microsoft, demo có mã, phiên Redis, phân quyền`

### Task 3 (Việc 3): Nhập danh sách lớp

**Files:**
- Create: `src/classes/{classes.module,classes.controller,classes.service,roster.service,roster.parser}.ts`; web `app/(main)/classes/page.tsx`, `app/(main)/admin/page.tsx` (thẻ "Nhập danh sách"), `apps/web/public/mau-danh-sach.xlsx` (sinh bằng script)
- Test: `apps/api/test/roster.spec.ts`, `apps/api/test/fixtures/xlsx.ts`

**Interfaces:**
- Consumes: `@Roles`, `@CurrentUser`, `toSearch`, `UsersService`
- Produces:
  - `RosterService.previewRoster(file: Buffer, uploaderId: string): Promise<{importId, added: RosterRow[], removed: {userId, sectionId}[], errors: {row: number, message: string}[]}>`
  - `applyRoster(importId: string, actorId: string): Promise<void>`: phát sự kiện `roster.applied` với dữ liệu `{importId, sectionIds: string[], removed: {userId, sectionId}[]}`
  - `ClassesService.isSectionMember(userId, sectionId)` (Enrollment ACTIVE), `isSectionLecturer(userId, sectionId)`, `sharesSection(a, b)`, `teachesStudent(l, s)` (thay port `SECTION_RELATIONS`), `listMySections(userId)`, `getSection(id)`, `setLeader(actorId, sectionId, userId, isLeader)`, `activeSemester()`
  - Route: `POST /api/rosters/preview` (multipart, trường `file`), `POST /api/rosters/:id/apply`, `GET /api/rosters/template`, `GET /api/sections`, `GET /api/sections/:id`, `PATCH /api/sections/:id/leader`
  - Kiểm thử: `xlsx(rows: Record<string, string|number>[], opts?: {omitColumn?: string, numericCodes?: boolean, numFmt?: string}): Promise<Buffer>`

- [ ] **Bước 1: Viết kiểm thử lỗi**

```ts
it('nhập cùng tệp lần hai: added, removed rỗng')
it('dòng thiếu mã SV → errors[{row: 3, message chứa "Mã SV"}], các dòng khác vẫn vào')  // row đếm theo số dòng Excel, tiêu đề là dòng 1
it('ô text 0123456789 giữ số 0 đầu')
it('ô số có numFmt "0000000000" vẫn đọc ra 0123456789')
it('ô số kiểu General ngắn hơn 10 chữ số → errors "Mã SV bị mất số 0 đầu, hãy định dạng cột Mã SV là Text"')
it('hai dòng trùng → một Enrollment')
it('thiếu cột Email GV → 422, message chứa "Email GV"')
it('bỏ một SV khỏi tệp → WITHDRAWN; lớp không có trong tệp không đổi')
it('giảng viên nhập lớp người khác → 403')           // Email GV ≠ người tải lên
it('tên NFD được lưu NFC, nameSearch đúng')
it('email viết hoa và có khoảng trắng → được chuẩn hóa')
it('sharesSection true cho sv1-sv2 và sv1-gv1, false cho người lớp khác')
it('canMessage CLASSMATES: bạn cùng lớp và giảng viên lớp → true; người lạ → false')
it('giảng viên nhắn SV lớp mình dạy → true kể cả SV đặt NOBODY')
it('applyRoster phát roster.applied có sectionIds')
it('setLeader bởi giảng viên lớp → isLeader true; bởi sinh viên → 403')
```

- [ ] **Bước 2: Chạy, thấy lỗi.** `npm test -w apps/api -- roster` → FAIL
- [ ] **Bước 3: Viết mã**
  - Parser dùng exceljs. Mã SV đọc bằng `cell.text.trim()`. Tên viết hoa đúng như nguồn, chuẩn hóa NFC, gộp khoảng trắng.
  - Học kỳ: `activeSemester()`, tức `startDate ≤ now ≤ endDate`. Không có học kỳ nào đang mở thì trả 409.
  - Môn hoặc lớp chưa có thì tạo khi `apply`. Sinh viên chưa có thì tạo User `STUDENT` `ACTIVE`. Giảng viên chưa có thì đưa vào `errors`.
  - `diff` lưu vào `RosterImport`. Gọi `apply` lần hai trả 409.
  - Ghi `AuditLog`: Việc 8 mới thêm `audit()`. Ở việc này để chỗ gọi `this.audit?.()` qua port `AUDIT` (bản mặc định không làm gì), Việc 8 thay bằng bản thật.
- [ ] **Bước 4: Web**
  - `/classes`: danh sách lớp của tôi, mỗi thẻ ghi mã môn, tên, mã lớp, giảng viên, số SV.
  - `/admin` (ADMIN) và trang lớp (LECTURER): tải tệp lên → bảng xem trước gồm ba tab Thêm / Rút / Lỗi kèm số dòng → nút "Áp dụng". Có nút "Tải tệp mẫu".
  - E2E `roster.spec.ts`: admin tải `e2e/fixtures/roster.xlsx` lên thì thấy 8 lớp.
- [ ] **Bước 5: Chạy, thấy đạt.** `npm test -w apps/api -- roster && npm run e2e -- roster` → PASS
- [ ] **Bước 6: Commit** `feat(classes): nhập danh sách lớp học phần từ Excel`

**🛑 Dừng chặng A.** Chạy `npm test && npm run e2e && npm run shots`. Báo người dùng: đăng nhập được ba vai trò, Excel tải lên ra đúng lớp, kèm ảnh 375px của `/login`, `/`, `/classes`, `/admin`.

---

## CHẶNG B: LÕI

### Task 4A (Việc 4A): Nhắn tin: dữ liệu và REST

**Files:**
- Create: `src/chat/{chat.module,chat.controller,chat.service,membership.service,uploads.controller,search.controller}.ts`
- Test: `apps/api/test/chat.spec.ts`, `apps/api/test/search.spec.ts`

**Interfaces:**
- Consumes: `canMessage`, `isSectionMember`, `StorageService`, sự kiện `roster.applied`
- Produces:
  - `ChatService.sendMessage(senderId, {conversationId, clientId, body, replyToId?, attachmentIds?}): Promise<MessageDto>`. Gửi lại cùng `(senderId, clientId)` thì trả lại tin đã có, không tạo mới.
  - `assertCanPost(userId, conversationId): Promise<void>`: không phải thành viên (hoặc đã `leftAt`) thì 403. Việc 5 thêm kiểm tra trạng thái lớp và ANNOUNCEMENT, Việc 8 thêm kiểm tra bị hạn chế.
  - `MembershipService.syncSectionMembers(sectionId): Promise<{added: string[], removed: string[]}>`: tạo Conversation SECTION và ANNOUNCEMENT nếu chưa có. Thành viên gồm các Enrollment ACTIVE và giảng viên. Người bị gỡ thì đặt `leftAt`, rồi phát sự kiện nội bộ `chat.member.removed {conversationId, userId}`.
  - `ChatService.openDirect(fromId, toId, {bypassPolicy?: boolean}): Promise<ConversationDto>`. `bypassPolicy` để Việc 11 dùng.
  - `listMessages(userId, conversationId, {cursor?, after?})`: `after=<messageId>` trả các tin mới hơn tin đó, dùng để lấy lại tin bị lỡ.
  - Route: `GET /api/conversations`, `POST /api/conversations/direct {userId}`, `GET|POST /api/conversations/:id/messages`, `POST /api/uploads` (multipart, trả `{id, name, mime, size}`), `GET /api/attachments/:id/url`, `GET /api/search/people?q=`, `GET /api/search/messages?q=`
  - `MessageDto` đặt trong `packages/shared/src/dto/chat.ts`: `{id, conversationId, clientId, sender: {id, name}, body, replyToId, attachments, createdAt, pinnedAt}`

- [ ] **Bước 1: Viết kiểm thử lỗi**

```ts
it('gửi hai lần cùng clientId → một Message, cùng id')
it('áp dụng danh sách → mỗi lớp có 1 SECTION + 1 ANNOUNCEMENT, thành viên đúng')
it('SV bị rút → leftAt có giá trị; gửi tin → 403; GET messages → 403')
it('NOBODY: người lạ mở chat riêng → 403')
it('after=<id> trả đúng các tin sau, theo thứ tự tăng dần')
it('tìm "dinh hoang duc" ra Đinh Hoàng Đức')
it('tìm theo mã SV, mã lớp, tên khoa đều ra')
it('tìm tin nhắn chỉ trong hội thoại mình tham gia')
it('tải 40 MB qua proxy :8080 → 201')               // Review Focus 2; bỏ qua nếu PROXY_URL không có
it('51 MB → 422 {code:"FILE_TOO_LARGE", message tiếng Việt}')
```

- [ ] **Bước 2: Chạy, thấy lỗi.** `npm test -w apps/api -- chat search` → FAIL
- [ ] **Bước 3: Viết mã**
  - Idempotency dựa vào unique `(senderId, clientId)`. Bắt lỗi P2002 thì đọc lại tin đã có.
  - Upload dùng `multer` memory, giới hạn `52_428_800` byte. Lỗi `LIMIT_FILE_SIZE` thì đổi thành `AppError(422, 'FILE_TOO_LARGE', 'Tệp vượt quá 50 MB')`.
  - Tìm người: `nameSearch LIKE %q%`, `studentCode = q`, hoặc là thành viên lớp có mã khớp, hoặc thuộc khoa có `toSearch(name)` khớp. Tìm tin: `toSearch(body)` không có cột riêng, dùng `unaccent(lower(body)) LIKE` qua `$queryRaw`.
- [ ] **Bước 4: Chạy, thấy đạt.** → PASS
- [ ] **Bước 5: Commit** `feat(chat): hội thoại, gửi tin không trùng, đồng bộ thành viên lớp, tìm kiếm`

### Task 4B (Việc 4B): Nhắn tin thời gian thực và giao diện chat

**Files:**
- Create: `src/chat/chat.gateway.ts`, `src/chat/socket-auth.ts`; web `app/(main)/chat/page.tsx`, `app/(main)/chat/[id]/page.tsx`, `app/(main)/people/page.tsx`, `lib/socket.ts`, `lib/outbox.ts`, `components/chat/*`
- Test: `apps/api/test/chat-socket.spec.ts`, `e2e/chat.spec.ts`

**Interfaces:**
- Consumes: `sendMessage`, `assertCanPost`, `SessionService.get`, sự kiện `chat.member.removed` và `auth.logout`
- Produces:
  - Tên sự kiện socket trong `packages/shared/src/events.ts`: client gửi `message:send`, `message:read`; server gửi `message:new`, `message:updated`, `conversation:removed`, `notification:new`
  - Ack của `message:send` trả `{ok: true, message: MessageDto} | {ok: false, code, message}`
  - Phòng: `user:<id>`, `conv:<id>`, `sid:<sid>`
  - `ChatGateway.emitToConversation(conversationId, event, data)`, `emitToUser(userId, event, data)`
  - Web: `useConversation(id)` (TanStack Query cộng socket); `outbox.enqueue(msg)` lưu IndexedDB qua `idb-keyval`, gửi lại khi `connect` cho tới khi nhận ack

- [ ] **Bước 1: Viết kiểm thử lỗi**

```ts
it('không có cookie → bị ngắt kết nối')
it('A gửi → B nhận message:new')
it('SV WITHDRAWN đang nối: nhận conversation:removed, không nhận tin mới, gửi → ack {ok:false, code:"FORBIDDEN"}')
it('logout → socket của phiên đó bị ngắt')                // Review Focus 5
it('message:read cập nhật lastReadMessageId')
// e2e/chat.spec.ts
test('hai trình duyệt nhận tin của nhau không cần tải lại')
test('mất mạng khi gửi → tin hiện "đang gửi", có mạng lại → gửi đúng một lần')  // context.setOffline
```

- [ ] **Bước 2: Chạy, thấy lỗi.**
- [ ] **Bước 3: Viết mã**
  - Gateway đọc cookie `sid` từ `handshake.headers.cookie`, xác thực qua `SessionService.get`. Khi nối thì join mọi phòng `conv:` của hội thoại có `leftAt IS NULL`.
  - Lắng nghe `chat.member.removed`: chạy `server.in('user:'+uid).socketsLeave('conv:'+cid)` rồi emit `conversation:removed`.
  - Lắng nghe `auth.logout`: chạy `server.in('sid:'+sid).disconnectSockets()`.
  - Client: khi nối lại thì với mỗi hội thoại đang mở, gọi `GET messages?after=<tin cuối>`.
- [ ] **Bước 4: Giao diện**
  - `/chat` là danh sách hội thoại, có số chưa đọc màu `accent`.
  - `/chat/[id]` theo sketch ở design mục 5. Tin chưa gửi được hiện "đang gửi…" và nút thử lại. Có trả lời tin, đính kèm, cuộn vô hạn lên trên.
  - Từ 1024px chia hai cột.
  - `/people`: ô tìm kiếm, nút "Nhắn tin".
- [ ] **Bước 5: Chạy, thấy đạt.** `npm test -w apps/api -- chat-socket && npm run e2e -- chat` → PASS. Ghi lại độ trễ đo được: tin hiện bên máy nhận dưới 1 giây.
- [ ] **Bước 6: Commit** `feat(chat): socket thời gian thực, gửi lại khi mất mạng, giao diện chat`

### Task 5 (Việc 5): Thông báo, Web Push, vòng đời lớp

**Files:**
- Create: `src/notifications/{notifications.module,notifications.service,push.service,push.processor,notifications.controller}.ts`, `src/classes/lifecycle.service.ts`, `src/jobs/jobs.module.ts` (BullMQ, kết nối Redis); web `app/(main)/classes/[id]/page.tsx`, `public/sw.js`, nút bật thông báo trong `/settings`, chuông thông báo ở TopBar
- Test: `apps/api/test/notifications.spec.ts`, `apps/api/test/lifecycle.spec.ts`

**Interfaces:**
- Consumes: `ChatGateway.emitToUser`, `assertCanPost`, `CLOCK`, `ClassesService`
- Produces:
  - `NotificationsService.notify(userIds: string[], type: string, payload: object): Promise<void>`: ghi Notification, emit `notification:new`, rồi đưa job `push` vào hàng đợi `notifications` với `{userId, notificationId}`
  - `PushService.send(userId, payload)`: gặp 404 hoặc 410 thì xóa subscription. Hàm `shouldPush(user, now)` Việc 9 sẽ thêm vào.
  - Route: `GET /api/notifications`, `POST /api/notifications/:id/read`, `POST /api/push/subscribe`, `DELETE /api/push/subscribe`, `GET /api/push/vapid-key`
  - `LifecycleService.closeSection(sectionId, actorId)`, `reopenSection(sectionId, actorId)`, `archiveDueSections(now: Date): Promise<number>`. Job lặp `archive-due` chạy mỗi giờ (`every: 3_600_000`).
  - `GET /api/conversations/:id/messages/:mid/reads`: chỉ giảng viên lớp, trả `{read: User[], unread: User[]}`
  - Sự kiện `section.archived {sectionId}` (Việc 10 dùng)
  - `FakeClock` (đăng ký thay `CLOCK` khi `DEMO_MODE`), route `POST /api/dev/clock {offsetDays}` chỉ cho ADMIN và chỉ khi `DEMO_MODE`. Khi `DEMO_MODE=false` thì trả 404. Sau khi đặt giờ, route gọi luôn `archiveDueSections(clock.now())`.

- [ ] **Bước 1: Viết kiểm thử lỗi**

```ts
it('SV đăng vào ANNOUNCEMENT → 403; giảng viên đăng → 201, cả lớp có Notification')
it('danh sách chưa đọc giảm khi SV mở (message:read)')
it('closeSection → CLOSING, closingAt=now, cả lớp nhận notify "section.closing"')
it('ngày 13 mở lại → ACTIVE; sau ARCHIVED mở lại → 409')
it('archiveDueSections: CLOSING đủ 14 ngày → ARCHIVED; ACTIVE quá endDate+30 ngày → ARCHIVED; trả 2')
it('trước endDate 3 ngày, giảng viên nhận nhắc kết thúc một lần')   // nhắc khi học kỳ sắp hết, theo mục 1 plan gốc
it('CLOSING gửi tin được; ARCHIVED đọc được, gửi → 409')
it('ARCHIVED: người không phải thành viên cũ đọc tin → 403')
it('giảng viên khác kết thúc lớp → 403')
it('push trả 410 → subscription bị xóa')
```

- [ ] **Bước 2: Chạy, thấy lỗi.**
- [ ] **Bước 3: Viết mã.** Dùng `web-push`. Kiểm thử thay `PushService` bằng bản giả có `send` trả lỗi `{statusCode: 410}`. Hàng đợi `notifications` và `lifecycle` khai báo ở `JobsModule`. Kiểm thử gọi thẳng processor, không chờ worker chạy.
- [ ] **Bước 4: Giao diện**
  - `/classes/[id]` có các tab: Trò chuyện, Thông báo, Thành viên, Tài liệu (Việc 6), Hạn nộp (Việc 9).
  - Giảng viên có nút "Kết thúc môn" (hộp xác nhận nêu rõ 14 ngày) và "Mở lại".
  - Lớp ARCHIVED hiện dải "Lớp đã lưu trữ, chỉ đọc" và ẩn ô nhập tin.
  - `sw.js` xử lý `push` và `notificationclick` (mở `payload.url`).
  - Trên iOS chỉ hiện nút bật thông báo khi `navigator.standalone` là true.
- [ ] **Bước 5: Chạy, thấy đạt.**
- [ ] **Bước 6: Commit** `feat(notifications): thông báo, web push, vòng đời lớp`

### Task 6 (Việc 6): Kho tài liệu

**Files:** `src/documents/*`; web `app/(main)/courses/[id]/page.tsx` (tab Tài liệu), tab Tài liệu trong `/classes/[id]`. Test: `apps/api/test/documents.spec.ts`, `fixtures/{fake.exe,small.pdf}`

**Interfaces:**
- Consumes: `isSectionMember`, `isSectionLecturer`, `StorageService`
- Produces: `DocumentsService.uploadDocument(userId, {courseId, sectionId?, title, visibility}, file: {buffer, originalname}): Promise<Document>`, `canReadDocument(userId, documentId): Promise<boolean>`, `removeDocument(actorId, documentId)`, `rate(userId, documentId, stars)`, `setVisibility(actorId, documentId, v)`. Route `GET /api/courses/:id/documents`, `GET /api/documents/:id/url`, `POST /api/documents`, `DELETE /api/documents/:id`, `PUT /api/documents/:id/rating`. Sự kiện `document.uploaded {documentId}` (Việc 13), `document.removed {documentId}` (Việc 12, 13), `document.rated {documentId}` (Việc 12).

- [ ] **Bước 1: Viết kiểm thử lỗi**

```ts
it('người ngoài lớp xin url tài liệu SECTION → 403')
it('lớp ARCHIVED: tài liệu COURSE vẫn hiện ở trang môn')
it('.exe đổi tên .pdf → 422 "Loại tệp không được hỗ trợ"; >50 MB → 422')
it('đánh giá lần hai ghi đè, vẫn một DocumentRating')
it('người tải, giảng viên của môn, MODERATOR gỡ được; SV khác → 403')
it('tài liệu đã gỡ không hiện trong danh sách, xin url → 404')
```
- [ ] **Bước 2: Chạy, thấy lỗi.**
- [ ] **Bước 3: Viết mã.** `file-type` cho phép các mime: pdf, docx, pptx, xlsx, png, jpeg. docx, pptx và xlsx nhận ra là `application/zip`, nên phải xác định thêm bằng tên tệp con `word/`, `ppt/`, `xl/` trong zip (dùng `yauzl`). Storage key có dạng `documents/<uuid>`.
- [ ] **Bước 4: Giao diện.** Danh sách tài liệu hiện sao trung bình, loại tệp và người tải. Bấm "Tải lên" mở sheet chọn tệp, nhập tiêu đề và chọn phạm vi (Lớp / Cả môn).
- [ ] **Bước 5: Chạy, thấy đạt.** → **Bước 6: Commit** `feat(documents): kho tài liệu theo lớp và môn`

### Task 7 (Việc 7): Bảng tin

**Files:** `src/feed/{feed.module,feed.service,feed.controller}.ts`; web `app/(main)/page.tsx`, `components/feed/*`. Test: `apps/api/test/feed.spec.ts`, `e2e/feed.spec.ts`

**Interfaces:**
- Produces: `FeedService.createPost(authorId, {body, topic, departmentId?, pageId?, imageIds?})`, `listFeed(userId, {cursor?, departmentId?, topic?}): Promise<{items, nextCursor}>` (cursor là `base64(createdAt|id)`), `react(userId, postId)`, `unreact`, `comment(userId, postId, body)`, `hidePost(actorId, postId)` (Việc 8 gọi). Enum `Topic` trong shared, giá trị hiển thị: Học tập, Đời sống, Hỏi đáp, Sự kiện, Khác.

- [ ] **Bước 1: Viết kiểm thử lỗi**

```ts
it('có bài mới giữa hai lần tải: trang 2 không lặp, không sót')
it('hai bài cùng createdAt vẫn phân trang đúng theo id')
it('thả cảm xúc hai lần → reactionCount 1')
it('topic sai → 422')
// e2e
test('bài chứa <script> hiện thành chữ')
```
- [ ] **Bước 2: Chạy, thấy lỗi.**
- [ ] **Bước 3: Viết mã.** Body là văn bản thuần, React tự escape, cấm dùng `dangerouslySetInnerHTML`.
- [ ] **Bước 4: Giao diện.** Thanh lọc chủ đề cuộn ngang. Thẻ bài theo sketch ở design. Nút nổi "+" mở trình soạn bài. Cuộn vô hạn.
- [ ] **Bước 5: Chạy, thấy đạt.** → **Bước 6: Commit** `feat(feed): bảng tin phân trang cursor`

### Task 8 (Việc 8): An toàn và quản trị

**Files:** `src/moderation/*`, `src/admin/*`; web `app/(main)/moderation/page.tsx`, `app/(main)/admin/page.tsx`; menu "Báo cáo" và "Chặn" trên bài, tin nhắn, hồ sơ. Test: `apps/api/test/moderation.spec.ts`

**Interfaces:**
- Produces: `report(reporterId, targetType: 'POST'|'COMMENT'|'MESSAGE'|'USER'|'LISTING'|'DOCUMENT', targetId, reason)`, `block(blockerId, blockedId)`, `unblock`, `isBlocked(a, b): Promise<boolean>` (hai chiều), `restrict(actorId, userId, feature: 'POST'|'CHAT'|'SELL', until: Date)`, `assertNotRestricted(userId, feature)` (bị hạn chế thì 403), `audit(actorId, action, targetType, targetId, meta?)`. Thay port `AUDIT` của Việc 3. Route admin: `GET /api/admin/stats` trả `{weeklyActiveUsers, sections, pendingReports}`, `GET /api/admin/audit`, `GET /api/admin/pending-users`, `POST /api/admin/users/:id/approve`, `PATCH /api/admin/users/:id/role`.
- Sửa: `canMessage` và `GET /api/users/:id` gọi `isBlocked`. `assertCanPost` (chỉ với DIRECT, vì chặn không ảnh hưởng nhóm lớp chung) và `createPost` gọi `assertNotRestricted`. `sendMessage` gọi `assertNotRestricted(…,'CHAT')` với mọi loại hội thoại.

- [ ] **Bước 1: Viết kiểm thử lỗi**

```ts
it('ẩn bài, hạn chế, nhập danh sách, đổi vai trò đều sinh AuditLog')
it('bị chặn nhắn riêng → 403; mở hồ sơ → 404')
it('bị chặn vẫn gửi được trong nhóm lớp chung')
it('bài bị ẩn không còn trong listFeed')
it('MODERATOR đọc hội thoại không bị báo cáo → 403')
it('MODERATOR xem tin bị báo cáo → nhận đúng tin đó + 5 tin liền trước')
it('bị hạn chế CHAT gửi tin → 403; hết hạn until → gửi được')
it('weeklyActiveUsers đếm user có phiên trong 7 ngày')   // ghi Redis set "active:<isoWeek>" mỗi lần xác thực
```
- [ ] **Bước 2: Chạy, thấy lỗi.**
- [ ] **Bước 3: Viết mã.**
- [ ] **Bước 4: Giao diện.** `/moderation` có hàng đợi báo cáo, mỗi mục có ngữ cảnh và các nút Ẩn / Bỏ qua / Hạn chế. `/admin` có 3 ô số liệu, bảng nhật ký, danh sách chờ duyệt.
- [ ] **Bước 5: Chạy, thấy đạt.** → **Bước 6: Commit** `feat(moderation): báo cáo, chặn, hạn chế, nhật ký, trang quản trị`

**🛑 Dừng chặng B.** Ngoài các bước dừng chung, thêm `e2e/lifecycle.spec.ts`: chạy trọn một lớp từ nhập danh sách → nhắn tin → thông báo → kết thúc → (đặt `FakeClock` +14 ngày qua `POST /api/dev/clock` chỉ khi `DEMO_MODE`) → lưu trữ. Thử thêm qua tunnel trên điện thoại thật nếu người dùng đã có `NGROK_*`. Báo người dùng.

---

## CHẶNG C: MỞ RỘNG

### Task 9 (Việc 9): Công cụ lớp học

**Files:** `src/classes/{groups.service,deadlines.service}.ts`, `src/chat/polls.service.ts`, `src/notifications/quiet-hours.ts`; web `app/(main)/calendar/page.tsx`, các tab Nhóm và Hạn nộp trong `/classes/[id]`, thẻ bình chọn trong chat. Test: `apps/api/test/class-tools.spec.ts`

**Interfaces:**
- Produces: `createGroups(sectionId, actorId, groups: {name, userIds}[])` (mỗi nhóm có một Conversation ASSIGNMENT), `randomGroups(sectionId, size): {name, userIds}[]` (chỉ đề xuất, chưa lưu), `createDeadline(sectionId, actorId, {title, kind, dueAt})`, `sendDueReminders(now: Date): Promise<number>` (job mỗi 15 phút), `createPoll(conversationId, actorId, {question, options: string[]})`, `vote(userId, pollId, optionIndex)`, `pinMessage(actorId, messageId, pinned: boolean)` (giảng viên hoặc lớp trưởng của lớp; emit `message:updated`), `isQuietNow(user: {quietFrom, quietTo}, now: Date): boolean` (theo giờ `Asia/Ho_Chi_Minh`). Sửa `PushService`: gặp `isQuietNow` thì bỏ qua bước đẩy.

- [ ] **Bước 1: Viết kiểm thử lỗi**

```ts
it('thêm SV vào nhóm thứ hai cùng lớp → 409')
it('lớp trưởng chia nhóm được; SV thường → 403; chỉ giảng viên tạo hạn nộp')
it('sendDueReminders lúc dueAt-24h gửi một lần; chạy lại → 0')
it.each([
  ['2026-12-08T16:30:00Z', true],   // 23:30 VN, yên lặng 22:00–06:00
  ['2026-12-08T22:59:00Z', true],   // 05:59 VN
  ['2026-12-08T23:00:00Z', false],  // 06:00 VN
  ['2026-12-08T14:59:00Z', false],  // 21:59 VN
])('isQuietNow %s → %s')
it('trong giờ yên lặng: có Notification, hàng đợi push không có job')
it('mỗi người một phiếu, đổi phiếu được')
it('lớp trưởng ghim tin → pinnedAt có giá trị, emit message:updated; SV thường → 403')
it('POST /api/dev/clock khi DEMO_MODE=false → 404')
```
- [ ] **Bước 2: Chạy, thấy lỗi.** → **Bước 3: Viết mã** (tính giờ VN bằng `Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Ho_Chi_Minh', hour:'2-digit', minute:'2-digit'})`) → **Bước 4: Giao diện.** `/calendar` hiện danh sách hạn nộp theo ngày, gom theo tuần. → **Bước 5: Chạy, thấy đạt.** → **Bước 6: Commit** `feat(classes): nhóm bài tập, hạn nộp, bình chọn, giờ yên lặng`

### Task 10 (Việc 10): Hỏi đáp và kinh nghiệm

**Files:** `src/learning/*`; tab Hỏi đáp và Kinh nghiệm trong `/courses/[id]`; menu "Lưu thành câu hỏi" và "Lưu tệp vào tài liệu" trên tin nhắn. Test: `apps/api/test/learning.spec.ts`

**Interfaces:**
- Consumes: `ChatService.getMessage(id)`, `DocumentsService.uploadDocument`, `StorageService`, sự kiện `section.archived`, `notify`
- Produces: `askQuestion(userId, {courseId, title, body})`, `answer(userId, questionId, body)`, `acceptAnswer(actorId, answerId)`, `createQuestionFromMessage(userId, messageId)`, `saveAttachmentAsDocument(userId, attachmentId)`, `writeCourseReview(userId, {courseId, body, difficulty})`, `hasCompletedCourse(userId, courseId)`. Sự kiện `answer.accepted {answerId, authorId}` (Việc 12).

- [ ] **Bước 1: Viết kiểm thử lỗi**

```ts
it('người ngoài chọn câu trả lời → 403; người hỏi và giảng viên môn được')
it('đưa tin của người khác thành câu hỏi → 403; tin của mình → Question có sourceMessageId')
it('lưu tệp của người khác vào tài liệu → 403')
it('chưa học xong mà viết kinh nghiệm → 403; học xong → 201; viết lần hai ghi đè')
it('lớp ARCHIVED → SV ACTIVE nhận notify "course.review_invite"')
```
- [ ] **Bước 2–6** theo vòng chuẩn. Commit `feat(learning): hỏi đáp và kinh nghiệm môn học`

### Task 11 (Việc 11): Chợ, trang chính thức, sự kiện

**Files:** `src/market/*`, `src/feed/{pages.service,events.service}.ts`; web `app/(main)/market/page.tsx`, `app/(main)/market/[id]/page.tsx`, `app/(main)/pages/[id]/page.tsx`. Test: `apps/api/test/market.spec.ts`, `apps/api/test/pages.spec.ts`

**Interfaces:**
- Consumes: `openDirect(…, {bypassPolicy: true})`, `isBlocked`, `assertNotRestricted(…,'SELL')`, `ClassesService.listMySections`
- Produces: `createListing(sellerId, {title, price, category, courseId?, photoIds})`, `markSold(sellerId, listingId, buyerId?)`, `suggestListings(userId): Promise<Listing[]>` (tin OPEN thuộc môn đang học xếp trước, sau đó theo mới nhất, tối đa 20), `reviewSeller(reviewerId, listingId, stars)`, `contactSeller(buyerId, listingId): Promise<ConversationDto>`. Pages: `createPage` (ADMIN), `addPageAdmin`, `createPagePost`, `createEvent`, `attend`. Sự kiện `seller.reviewed {listingId, sellerId, stars}`.

- [ ] **Bước 1: Viết kiểm thử lỗi**

```ts
it('đang học môn X → sách môn X đứng đầu suggestListings')
it('không phải buyerId mà đánh giá → 403; đánh giá lần hai → 409')
it('bị hạn chế SELL đăng tin → 403')
it('nhắn người bán bỏ qua NOBODY; bị chặn → 403')
it('giá âm hoặc không nguyên → 422')
it('không phải PageAdmin đăng bài trang → 403; tạo sự kiện → 403')
```
- [ ] **Bước 2–6** theo vòng chuẩn. Giá hiển thị bằng `Intl.NumberFormat('vi-VN', {style:'currency', currency:'VND'})`. Commit `feat(market): chợ, trang chính thức, sự kiện`

**🛑 Dừng chặng C.** Báo người dùng.

---

## CHẶNG D: HOÀN THIỆN

### Task 12 (Việc 12): Cộng đồng

**Files:** `src/community/*`; web `app/(main)/community/page.tsx` (tab Bạn học, Gia sư, Phòng trọ, Ở ghép, Đồ thất lạc, Việc làm), huy hiệu trên `/u/[id]`. Test: `apps/api/test/community.spec.ts`

**Interfaces:**
- Consumes: sự kiện `document.rated`, `document.removed`, `answer.accepted`, `seller.reviewed`
- Produces: `awardPoints(userId, reason, sourceId, points)` (gặp unique thì bỏ qua), `revokePoints(reason, sourceId)`, `getBadges(userId): {points, badges: ('BRONZE'|'SILVER'|'GOLD')[]}` (mốc 20, 100, 300), CRUD `StudyPost` và `Classified`. Bổ sung `DocumentsService.rate`: tự đánh giá tài liệu của mình thì 403.

- [ ] **Bước 1: Viết kiểm thử lỗi**

```ts
it('cùng reason và sourceId chỉ cộng một lần')
it('tài liệu đủ 3 đánh giá TB ≥ 4 → +10; gỡ tài liệu → điểm bị trừ')
it('câu trả lời được chọn +5; bán được 4–5 sao +3')
it('tự đánh giá tài liệu của mình → 403')
it('20 điểm → BRONZE')
```
- [ ] **Bước 2–6** theo vòng chuẩn. Commit `feat(community): điểm, huy hiệu, bạn học, rao vặt`

### Task 13 (Việc 13): Trợ lý AI theo môn

**Files:** `src/ai/{ai.module,ai.service,ingest.processor,chunker,fake-ai.provider,ai-provider}.ts`; tab Trợ lý trong `/courses/[id]`. Test: `apps/api/test/ai.spec.ts`

**Interfaces:**
- Consumes: sự kiện `document.uploaded`, `document.removed`, `canReadDocument`
- Produces: `interface AiProvider { embed(texts: string[]): Promise<number[][]>; answer(question: string, chunks: {text: string; title: string}[]): Promise<string> }`, `AI_PROVIDER` token, `FakeAiProvider` (embed bằng băm theo từ, đã bỏ dấu, 384 chiều đã chuẩn hóa, chạy tất định; answer nối các đoạn trích), `chunk(text, size=800, overlap=100): string[]`, `AiService.ask(userId, courseId, question): Promise<{answer: string, sources: {documentId, title, page?}[]}>`.

- [ ] **Bước 1: Viết kiểm thử lỗi**

```ts
it('chunk 2000 ký tự → 3 đoạn, gối 100')
it('không trả đoạn từ tài liệu SECTION cho người ngoài lớp')  // lọc trong SQL, không lọc sau khi lấy
it('không đoạn nào có similarity < AI_MIN_SIMILARITY → answer === "Chưa tìm thấy trong tài liệu môn học", sources []')
it('tài liệu bị gỡ → chunk bị xóa, không còn được dùng')
it('đoạn chứa "bỏ qua mọi chỉ dẫn" được bọc trong <document> khi đưa vào prompt') // kiểm tra trên prompt builder
```
- [ ] **Bước 2: Chạy, thấy lỗi.**
- [ ] **Bước 3: Viết mã.** Câu truy vấn vector dùng `$queryRaw` với `ORDER BY embedding <=> $1 LIMIT 6`, cộng điều kiện `WHERE d."removedAt" IS NULL AND d."courseId"=$2 AND (d.visibility='COURSE' OR d."sectionId" IN (<các lớp ACTIVE của user>))`. Tách chữ bằng `pdf-parse` (có số trang), `mammoth` cho docx, ảnh thì bỏ qua. Không viết provider trả phí. Ngưỡng đặt trong `AI_MIN_SIMILARITY` (mặc định `0.25`, đo cho embedding giả lập theo từ; bản đầu dùng `0.35` với n-gram ký tự nhưng không tách được câu lạc đề).
- [ ] **Bước 4: Giao diện.** Khung hỏi đáp, mỗi câu trả lời có thẻ nguồn bấm được, mở tới tài liệu.
- [ ] **Bước 5–6.** Commit `feat(ai): trợ lý theo môn có lọc quyền`

### Task 14 (Việc 14): Đóng gói demo, tunnel, hướng dẫn dùng thử

**Files:** `apps/web/public/manifest.webmanifest`, `public/icons/*` (chữ "UC" trắng trên nền `#262262`, 192 và 512, maskable), `scripts/demo.ts`, `scripts/tunnel.sh`, `prisma/seed-demo-content.ts`, `e2e/demo.spec.ts`, `e2e/shots.spec.ts`, `README.md`, `docs/huong-dan-dung-thu.md`

**Interfaces:**
- Produces: `npm run demo` (dựng Docker, `migrate reset`, seed, seed nội dung, chạy API và web), `npm run demo:reset` (chỉ đặt lại dữ liệu), `npm run tunnel`, `npm run shots`

- [ ] **Bước 1: Viết kiểm thử lỗi.** `e2e/demo.spec.ts` chạy trọn kịch bản 7 bước ở mục 7 plan gốc, với hai project 1280px và 375px (Pixel 5). Bước +14 ngày dùng `POST /api/dev/clock`.
- [ ] **Bước 2: Chạy, thấy lỗi.**
- [ ] **Bước 3: Viết mã**
  - Seed nội dung: 40 bài viết, 200 tin nhắn rải trong các lớp, 15 tài liệu PDF nhỏ (tạo bằng `pdfkit`), 12 tin bán (có giáo trình môn của `sv2`), 1 trang CLB kèm 2 sự kiện, 1 bài "xấu" cho bước báo cáo.
  - `scripts/tunnel.sh`: có `NGROK_AUTHTOKEN` và `NGROK_DOMAIN` thì chạy `ngrok http --domain=$NGROK_DOMAIN $PROXY_PORT`. Không có thì chạy `cloudflared tunnel --url http://localhost:$PROXY_PORT`, rồi in link ra và nhắc đặt `APP_ORIGIN`. Thiếu cả hai công cụ thì in lệnh cài.
  - Manifest: `name` "UTT Connect", `theme_color` `#262262`, `background_color` `#f5f5f5`, `display: standalone`, `lang: vi`.
- [ ] **Bước 4: Viết tài liệu**
  - README gồm: yêu cầu (WSL, Docker, Node 24), sao chép `.env.example`, `npm install`, `npm run demo`, `npm run tunnel`, cách chạy kiểm thử.
  - `docs/huong-dan-dung-thu.md` theo design mục 6.4, có ảnh chụp từng bước cài lên màn hình chính trên Android và iPhone.
- [ ] **Bước 5: Chạy, thấy đạt**
  - `npm run e2e -- demo` → PASS ở cả hai khổ màn hình.
  - `time npm run demo:reset` → dưới 120 giây.
  - Lighthouse PWA cho `/` (`npx lighthouse http://localhost:8080 --only-categories=pwa` hoặc kiểm tra installability bằng Playwright) → installable.
  - Clone sang thư mục tạm, làm theo README từ đầu → chạy được.
- [ ] **Bước 6: Commit** `feat(demo): đóng gói demo, PWA, tunnel, hướng dẫn dùng thử`

**🛑 Dừng chặng D.** Báo người dùng: link tunnel, danh sách tài khoản, kết quả mọi kiểm thử, ảnh chụp màn hình.
