# UTT Connect: Implementation Plan (bản demo đầy đủ tính năng)

> **For agentic workers:** REQUIRED SUB-SKILL (nếu có): dùng superpowers:executing-plans hoặc superpowers:subagent-driven-development để làm từng việc. Không có skill đó thì cứ theo mục 0. Các bước dùng checkbox `- [ ]` để theo dõi.

**Goal:** Xây bản demo chạy được, đủ mọi tính năng, của mạng xã hội nội bộ trường Đại học Công nghệ Giao thông vận tải (UTT). Sau demo, sản phẩm sẽ chạy thật ở trường.

**Architecture:** Một ứng dụng NestJS chia module (REST + Socket.IO), một ứng dụng Next.js dạng PWA, dùng chung kiểu dữ liệu trong monorepo. Không dùng microservices.

**Tech Stack:** TypeScript, npm workspaces, NestJS, Prisma, PostgreSQL (pgvector, unaccent), Redis, BullMQ, Socket.IO, MinIO, Next.js App Router, Tailwind CSS, Jest + Supertest, Playwright.

**Spec:** mục 1 đến 5 của chính tệp này. Không cần tài liệu nào khác.

---

## 0. Hướng dẫn cho session thực hiện

1. Đọc hết tệp trước khi viết mã. Lưu tệp vào `docs/plan.md` trong repo.
2. Cần máy có Node.js bản LTS, Docker và mạng để `npm install`. Thiếu thì báo người dùng ngay, đừng viết mã không chạy thử được.
3. Mỗi việc: viết kiểm thử theo mục **Kiểm thử** → chạy thấy lỗi → viết mã → chạy thấy đạt → tick checkbox → commit `feat(<module>): ...`.
4. Kiểm thử ghi "(E2E)" viết bằng Playwright ở `e2e/`; còn lại viết bằng Jest ở `apps/api/test/<module>.spec.ts`, chạy với PostgreSQL thật trong Docker.
5. Hết mỗi chặng thì dừng, chạy toàn bộ kiểm thử, báo người dùng xem thử trước khi sang chặng sau.
6. Tiếp tục dở dang: tìm checkbox đầu tiên chưa tick và đối chiếu `git log`.
7. Trả lời người dùng bằng tiếng Việt.

## 1. Yêu cầu

Ý tưởng trung tâm: **lớp học phần**. Danh sách lớp sinh ra nhóm chat; nhóm chat sinh ra tài liệu và hỏi đáp; kết thúc môn thì tài liệu ở lại cho khóa sau.

Người dùng đã chốt:

- Chỉ email trường đăng nhập được. **Giảng viên dùng Google, sinh viên dùng Microsoft.**
- Nhắn tin liên kết với danh sách sinh viên để lập nhóm môn dễ dàng.
- Giảng viên trao đổi với sinh viên lớp mình dạy và **kết thúc môn** được.
- Có mua bán, chia sẻ kinh nghiệm học, chia sẻ tài liệu.
- Trường cho dùng danh sách lớp học phần.
- Không có hạn chót; cần **demo đầy đủ tính năng** trước.

Đề xuất của kế hoạch, người dùng có thể đổi: công nghệ, các mốc 14 ngày và 30 ngày, giới hạn 50 MB, mọi tính năng không nằm trong danh sách trên.

**Ngoài phạm vi:** thanh toán và giữ tiền, lưu điểm hay số căn cước, gọi thoại/video, app iOS/Android gốc, tài khoản cựu sinh viên.

### Vai trò

| Vai trò | Quyền |
| --- | --- |
| STUDENT | Đăng bài, nhắn tin, chia sẻ tài liệu, mua bán, lập nhóm học |
| Lớp trưởng (cờ `isLeader` trong Enrollment) | Thêm: ghim tin, tạo bình chọn, chia nhóm bài tập trong lớp đó |
| LECTURER | Quản lý lớp mình dạy: nhập danh sách, thông báo, tài liệu, hạn nộp, kết thúc môn |
| MODERATOR | Xử lý báo cáo, ẩn nội dung, hạn chế tài khoản |
| ADMIN | Nhập mọi danh sách, gán vai trò, xem thống kê và nhật ký |

Vai trò lấy từ danh sách trường; người dùng không tự chọn.

### Vòng đời lớp

`ACTIVE → CLOSING → ARCHIVED`

- Giảng viên bấm kết thúc → `CLOSING`, cả lớp nhận thông báo. Trong 14 ngày vẫn nhắn tin được và giảng viên mở lại được.
- Đủ 14 ngày → `ARCHIVED`: chỉ đọc, chỉ thành viên cũ xem tin nhắn. Tài liệu `visibility=COURSE` vẫn ở trang môn.
- Quên kết thúc: nhắc khi học kỳ hết hạn, tự `ARCHIVED` sau `semester.endDate` + 30 ngày.

## 2. Global Constraints

- Mọi quyền kiểm tra ở API và socket. Ẩn nút trên giao diện không tính là bảo vệ.
- Dữ liệu demo giả hoàn toàn; không commit dữ liệu sinh viên thật hay khóa bí mật. Có `.env.example`.
- Đăng nhập thử chỉ bật khi `DEMO_MODE=true`. API từ chối khởi động nếu `NODE_ENV=production` và `DEMO_MODE=true` cùng bật. Demo chạy với `NODE_ENV=demo`.
- Giao diện tiếng Việt, thiết kế cho màn hình rộng 375px trước. Không sao chép logo trường; dùng chữ "UTT Connect".
- Lưu thời gian UTC, hiển thị `Asia/Ho_Chi_Minh`.
- Phiên đăng nhập: cookie httpOnly, SameSite=Lax, lưu trong Redis. Không để token trong localStorage.
- Danh sách dùng phân trang cursor `{items, nextCursor}`. Lỗi trả `{code, message}`, `message` bằng tiếng Việt.
- Mã lỗi: 401 chưa đăng nhập, 403 thiếu quyền, 404 không thấy, 409 sai trạng thái, 422 dữ liệu sai.
- Tên miền và tenant chưa biết, để trong biến môi trường, **không đoán**: `LECTURER_GOOGLE_DOMAIN`, `STUDENT_MS_TENANT_ID`, `GOOGLE_CLIENT_ID/SECRET`, `MS_CLIENT_ID/SECRET`.

## 3. Review Focus

Năm lỗi dễ gặp nhất, đều có kiểm thử ở việc ghi trong ngoặc:

1. Excel thật bị thiếu cột, trùng dòng, mất số 0 đầu mã sinh viên → báo đúng dòng, không nhập hỏng (Việc 3).
2. Tài khoản ngoài trường, hoặc sinh viên vào bằng Google → từ chối ở máy chủ (Việc 2).
3. Sinh viên rút môn khi đang mở chat → mất quyền ngay, cả trên socket đang nối (Việc 4).
4. Mạng chập chờn khi gửi tin → không mất, không trùng (Việc 4).
5. Tìm tên không dấu → vẫn ra đúng người (Việc 4).

## 4. Cấu trúc tệp

```
utt-connect/
  docker-compose.yml          postgres (pgvector), redis, minio
  .env.example
  docs/plan.md
  apps/api/
    prisma/schema.prisma, seed.ts
    src/common/               prisma.service, guards, storage.service, errors
    src/<module>/             <module>.module / .controller / .service / dto
    test/<module>.spec.ts
  apps/web/app/               các trang ở mục 5
  packages/shared/src/        enum, kiểu DTO, tên sự kiện socket
  e2e/
```

Module: `auth users classes chat notifications documents feed moderation learning market community ai`.

Module chỉ gọi nhau qua service được export; không truy vấn bảng của module khác.

## 5. Dữ liệu, trang và sự kiện

Mọi bảng có `id` (uuid) và `createdAt`. `?` là cho phép rỗng.

| Module | Bảng và cột chính |
| --- | --- |
| users | **User**: email unique, name, nameSearch (chữ thường, không dấu), role, studentCode? unique, departmentId?, provider?, providerSubject?, messagePolicy (EVERYONE/CLASSMATES/NOBODY), profilePolicy (cùng giá trị), quietFrom?, quietTo?, status (PENDING/ACTIVE) · **Department**: code, name |
| classes | **Semester**: name, startDate, endDate · **Course**: code unique, name, departmentId · **ClassSection**: courseId, semesterId, code, lecturerId, status, closingAt?, archivedAt?; unique(courseId, semesterId, code) · **Enrollment**: userId, sectionId, status (ACTIVE/WITHDRAWN), isLeader; unique(userId, sectionId) · **RosterImport**: uploaderId, diff json, appliedAt? · **AssignmentGroup**: sectionId, name, conversationId · **GroupMember**: groupId, sectionId, userId; unique(sectionId, userId) · **Deadline**: sectionId, title, kind (SUBMISSION/EXAM), dueAt, remindedAt? |
| chat | **Conversation**: type (DIRECT/GROUP/SECTION/ANNOUNCEMENT/ASSIGNMENT), sectionId?, title? · **ConversationMember**: conversationId, userId, lastReadMessageId?, leftAt? · **Message**: conversationId, senderId, clientId, body, replyToId?, pinnedAt?, hiddenAt?; unique(senderId, clientId) · **Attachment**: messageId?, storageKey, name, mime, size · **Poll**, **PollVote** |
| notifications | **Notification**: userId, type, payload json, readAt? |
| documents | **Document**: courseId, sectionId?, uploaderId, title, storageKey, mime, size, visibility (SECTION/COURSE), removedAt? · **DocumentRating**: unique(documentId, userId), stars 1–5 |
| feed | **Page**: name, kind (DEPARTMENT/OFFICE/CLUB) · **PageAdmin** · **Post**: authorId, pageId?, departmentId?, topic, body, hiddenAt? · **Comment** · **Reaction**: unique(postId, userId) · **Event**: pageId, title, place, startsAt · **EventAttendee** |
| moderation | **Report**: reporterId, targetType, targetId, reason, status · **Block**: unique(blockerId, blockedId) · **Restriction**: userId, feature (POST/CHAT/SELL), until · **AuditLog**: actorId, action, targetType, targetId, meta |
| learning | **Question**: courseId, authorId, title, body, sourceMessageId?, acceptedAnswerId? · **Answer** · **CourseReview**: unique(courseId, userId), body, difficulty 1–5 |
| market | **Listing**: sellerId, title, price (VND, số nguyên), courseId?, category, status (OPEN/SOLD), buyerId? · **SellerReview**: listingId unique, reviewerId, stars |
| community | **StudyPost**: kind (STUDY_BUDDY/TUTOR), courseId · **Classified**: kind (ROOM/ROOMMATE/LOST_FOUND/JOB) · **PointEntry**: unique(userId, reason, sourceId), points |
| ai | **DocumentChunk**: documentId, page?, text, embedding vector |

**Trang web:** `/login`, `/pending`, `/` (bảng tin), `/chat/[id]`, `/classes`, `/classes/[id]`, `/courses/[id]` (tài liệu, hỏi đáp, kinh nghiệm, trợ lý AI), `/market`, `/community`, `/pages/[id]`, `/calendar`, `/people`, `/u/[id]`, `/settings`, `/moderation`, `/admin`. Điện thoại có thanh dưới năm mục: Bảng tin, Tin nhắn, Lớp học, Chợ, Cá nhân.

**Socket:** client gửi `message:send`, `message:read`; server gửi `message:new`, `message:updated`, `conversation:removed`, `notification:new`.

---

## 6. Các việc

Làm lần lượt 1–5. Sau đó 6, 7, 8 song song được. 9–14 lần lượt.

### CHẶNG A: NỀN TẢNG

#### Việc 1: Khung dự án và dữ liệu giả

**Files:** `docker-compose.yml`, `.env.example`, `apps/api/prisma/*`, `apps/api/src/common/*`, `apps/web/app/layout.tsx`, `packages/shared/*`

**Produces:** `PrismaService`; `StorageService.put(key, buffer, mime)`, `StorageService.signedUrl(key): Promise<string>` (hết hạn sau 5 phút); toàn bộ schema mục 5.

**Seed:** 2 khoa, 6 môn, 1 học kỳ đang mở, 8 lớp, 5 giảng viên, 120 sinh viên, 1 moderator, 1 admin. Email giả dùng đuôi `@demo.test`. Tài khoản cố định: `admin@`, `mod@`, `gv1@`, `sv1@`, `sv2@demo.test`; `sv1` và `sv2` học chung lớp của `gv1`.

**Kiểm thử:**
- [ ] Chạy seed hai lần vẫn đúng 120 sinh viên
- [ ] `GET /health` trả 200 khi DB và Redis chạy, 503 khi một trong hai tắt

#### Việc 2: Đăng nhập và phân quyền

**Files:** `src/auth/*`, `src/users/*`, `src/common/guards/*`; trang `/login`, `/pending`, `/settings`, `/u/[id]`

**Produces:** `verifyIdentity(provider: 'google'|'microsoft', idToken: string): Promise<User>`; decorator `@Roles(...roles)`, `@CurrentUser()`; `UsersService.canMessage(fromId, toId): Promise<boolean>`; `POST /auth/demo {email}`.

**Quy tắc:**
- Luôn kiểm tra chữ ký, `aud`, `iss`, `exp`, `nonce`.
- Google: `hd === LECTURER_GOOGLE_DOMAIN` và `email_verified`; chỉ khớp người không phải STUDENT.
- Microsoft: `tid === STUDENT_MS_TENANT_ID`; chỉ khớp STUDENT. Lần đầu khớp `preferred_username` với danh sách, sau đó định danh bằng `oid`. **Không dùng claim `email` của Microsoft để xác thực.**
- Đúng tổ chức nhưng chưa có trong danh sách → tạo User `PENDING`, chỉ vào được `/pending`.
- `CLASSMATES` là có chung lớp, kể cả giảng viên lớp đó. Giảng viên luôn nhắn được sinh viên lớp mình đang dạy.

**Kiểm thử** (tự ký token bằng khóa test):
- [ ] Google thiếu hoặc sai `hd` → 403
- [ ] Microsoft sai `tid` → 403, kể cả khi claim `email` là email trường
- [ ] Sinh viên vào bằng Google → 403
- [ ] Email đúng tổ chức nhưng ngoài danh sách → `PENDING`, gọi API khác nhận 403
- [ ] STUDENT gọi API của ADMIN → 403
- [ ] `DEMO_MODE=false` → `POST /auth/demo` trả 404; production + demo → không khởi động

#### Việc 3: Nhập danh sách lớp

**Files:** `src/classes/roster.service.ts`, `src/classes/*`; trang `/classes`, `/admin`

**Consumes:** `@Roles`. **Produces:** `previewRoster(file, uploaderId): Promise<{importId, added[], removed[], errors: {row, message}[]}>`; `applyRoster(importId): Promise<void>`; `isSectionMember(userId, sectionId): Promise<boolean>`; `isSectionLecturer(userId, sectionId): Promise<boolean>`.

**Quy tắc:** tệp `.xlsx`, cột đúng tên: `Mã SV`, `Họ tên`, `Email`, `Mã môn`, `Tên môn`, `Mã lớp`, `Email GV`. Đọc mã SV là chuỗi. Nhập vào học kỳ đang mở. Thành viên chỉ bị đánh dấu rút ở những lớp có trong tệp. Giảng viên chỉ nhập lớp mình dạy. Có nút tải tệp mẫu và nút gán lớp trưởng.

**Kiểm thử:**
- [ ] Nhập cùng tệp lần hai: `added`, `removed` đều rỗng
- [ ] Dòng thiếu mã SV nằm trong `errors` đúng số dòng; dòng khác vẫn nhập
- [ ] Mã `0123456789` giữ số 0 đầu; hai dòng trùng chỉ tạo một Enrollment
- [ ] Thiếu cột bắt buộc → 422, nêu tên cột
- [ ] Bỏ một sinh viên khỏi tệp → `WITHDRAWN`; lớp không có trong tệp không đổi
- [ ] Giảng viên nhập lớp người khác → 403

**Xong chặng A:** đăng nhập ba vai trò, tải Excel ra đúng lớp.

### CHẶNG B: LÕI (P1)

#### Việc 4: Nhắn tin thời gian thực

**Files:** `src/chat/*`; trang `/chat`, `/people`

**Consumes:** `canMessage`, `isSectionMember`, `StorageService`. **Produces:** `sendMessage(senderId, {conversationId, clientId, body, replyToId?, attachmentIds?}): Promise<Message>`; `syncSectionMembers(sectionId): Promise<void>`; `assertCanPost(userId, conversationId): Promise<void>`.

**Quy tắc:** `applyRoster` phát sự kiện `roster.applied`; chat lắng nghe và gọi `syncSectionMembers`, tạo một Conversation SECTION và một ANNOUNCEMENT cho mỗi lớp. Ai bị gỡ thì đẩy socket ra khỏi phòng và gửi `conversation:removed`. Client tự sinh `clientId` (uuid), gửi lại khi chưa có phản hồi, và tải tin bị lỡ khi nối lại. Tìm tin nhắn chỉ trong hội thoại mình tham gia. Ảnh và tệp tối đa 50 MB.

**Kiểm thử:**
- [ ] Gửi hai lần cùng `clientId` → một Message
- [ ] Sinh viên `WITHDRAWN` đang nối socket: nhận `conversation:removed`, không nhận tin mới, gửi bị 403
- [ ] Tìm `dinh hoang duc` ra `Đinh Hoàng Đức`; tìm theo mã SV, lớp, khoa đều ra
- [ ] Người đặt `NOBODY` không nhận được tin từ người lạ (403)
- [ ] (E2E) Hai trình duyệt nhận tin của nhau không cần tải lại

#### Việc 5: Thông báo và vòng đời lớp

**Files:** `src/notifications/*`, `src/classes/lifecycle.service.ts`; trang `/classes/[id]`

**Produces:** `notify(userIds: string[], type: string, payload: object): Promise<void>`; `closeSection(sectionId, actorId)`, `reopenSection(sectionId, actorId)`, `archiveDueSections(now: Date): Promise<number>`; BullMQ chạy `archiveDueSections` mỗi giờ.

**Quy tắc:** theo "Vòng đời lớp" ở mục 1. Kênh ANNOUNCEMENT chỉ giảng viên đăng; giảng viên xem danh sách đã đọc/chưa đọc. `assertCanPost` kiểm tra cả trạng thái lớp.

**Kiểm thử:**
- [ ] Sinh viên đăng vào ANNOUNCEMENT → 403
- [ ] Danh sách chưa đọc giảm khi sinh viên mở thông báo
- [ ] Ngày 13 mở lại → `ACTIVE`; sau khi `ARCHIVED` mở lại → 409
- [ ] `archiveDueSections`: CLOSING đủ 14 ngày và lớp quá hạn 30 ngày đều thành `ARCHIVED`
- [ ] Lớp `CLOSING` gửi tin được; `ARCHIVED` đọc được, gửi nhận 409
- [ ] Giảng viên khác kết thúc lớp → 403

#### Việc 6: Kho tài liệu

**Files:** `src/documents/*`; trang `/courses/[id]`

**Produces:** `uploadDocument(userId, {courseId, sectionId?, title, visibility}, file): Promise<Document>`; `canReadDocument(userId, documentId): Promise<boolean>`; `removeDocument(actorId, documentId)`.

**Quy tắc:** PDF, DOCX, PPTX, XLSX, PNG, JPG; tối đa 50 MB; kiểm tra nội dung tệp chứ không chỉ đuôi. `SECTION` chỉ thành viên lớp đọc; `COURSE` mọi người đã đăng nhập đọc. Sinh viên tải lên được cả hai loại; giảng viên của lớp đổi được `visibility`. Người tải, giảng viên của môn và MODERATOR gỡ được.

**Kiểm thử:**
- [ ] Người ngoài lớp xin link tài liệu SECTION → 403
- [ ] Lớp `ARCHIVED`: tài liệu COURSE vẫn hiện ở trang môn
- [ ] Tệp `.exe` đổi tên `.pdf` → 422; tệp trên 50 MB → 422
- [ ] Mỗi người đánh giá một lần, lần sau ghi đè

#### Việc 7: Bảng tin

**Files:** `src/feed/*`; trang `/`

**Produces:** `createPost(authorId, {body, topic, departmentId?, pageId?})`; `listFeed(userId, {cursor?, departmentId?, topic?}): Promise<{items, nextCursor}>`.

**Quy tắc:** chủ đề: Học tập, Đời sống, Hỏi đáp, Sự kiện, Khác. Mới nhất trước; cursor là (`createdAt`, `id`). Nội dung là văn bản thuần. Ảnh đính kèm lưu qua StorageService.

**Kiểm thử:**
- [ ] Có bài mới giữa hai lần tải trang: không lặp, không sót bài cũ
- [ ] Bài chứa `<script>` hiện thành chữ (E2E)
- [ ] Thả cảm xúc hai lần chỉ tính một

#### Việc 8: An toàn và quản trị

**Files:** `src/moderation/*`; trang `/moderation`, `/admin`

**Produces:** `report(reporterId, targetType, targetId, reason)`; `block(blockerId, blockedId)`; `isBlocked(a, b): Promise<boolean>` (hai chiều); `restrict(actorId, userId, feature, until)`; `assertNotRestricted(userId, feature)`; `audit(actorId, action, targetType, targetId, meta?)`.

**Quy tắc:** bổ sung `isBlocked` vào `canMessage` và trang hồ sơ, `assertNotRestricted` vào chat và feed. Chặn không ảnh hưởng nhóm lớp chung. MODERATOR chỉ xem tin bị báo cáo và 5 tin liền trước. `/admin` có số người dùng hoạt động theo tuần, số lớp, số báo cáo chờ, nhật ký, duyệt tài khoản PENDING.

**Kiểm thử:**
- [ ] Ẩn bài, hạn chế, nhập danh sách, đổi vai trò đều sinh AuditLog
- [ ] Người bị chặn nhắn riêng → 403; mở hồ sơ → 404
- [ ] Bài bị ẩn không còn trong `listFeed`
- [ ] MODERATOR đọc hội thoại không bị báo cáo → 403
- [ ] Người bị hạn chế CHAT gửi tin → 403

**Xong chặng B:** chạy trọn một lớp từ nhập danh sách tới lưu trữ.

### CHẶNG C: MỞ RỘNG (P2)

#### Việc 9: Công cụ lớp học

**Files:** `src/classes/groups.service.ts`, `src/classes/deadlines.service.ts`, `src/chat/polls.service.ts`; trang `/calendar`, `/classes/[id]`

**Produces:** `createGroups(sectionId, actorId, groups: {name, userIds}[])`; `createDeadline(sectionId, actorId, {title, kind, dueAt})`; `sendDueReminders(now: Date): Promise<number>`; `createPoll(conversationId, actorId, {question, options})`.

**Quy tắc:** giảng viên hoặc lớp trưởng chia nhóm và tạo bình chọn, có nút chia ngẫu nhiên; mỗi nhóm có chat ASSIGNMENT. Chỉ giảng viên tạo hạn nộp. Giờ yên lặng: tin vẫn lưu, chỉ không đẩy thông báo.

**Kiểm thử:**
- [ ] Thêm sinh viên vào nhóm thứ hai cùng lớp → 409
- [ ] `sendDueReminders` trước hạn 24 giờ gửi một lần; chạy lại không gửi nữa
- [ ] Trong giờ yên lặng (kể cả qua nửa đêm 22:00–06:00): có tin, không có đẩy
- [ ] Mỗi người bình chọn một phiếu, đổi phiếu được

#### Việc 10: Hỏi đáp và kinh nghiệm

**Files:** `src/learning/*`; hai mục trong `/courses/[id]`

**Produces:** `askQuestion(userId, {courseId, title, body})`; `acceptAnswer(actorId, answerId)`; `createQuestionFromMessage(userId, messageId)`; `saveAttachmentAsDocument(userId, attachmentId)`; `writeCourseReview(userId, {courseId, body, difficulty})`.

**Quy tắc:** chỉ tác giả đưa được tin nhắn hoặc tệp của mình ra công khai. "Đã học xong" là có Enrollment ACTIVE trong lớp ARCHIVED của môn. Khi lớp ARCHIVED thì `notify` mời viết kinh nghiệm.

**Kiểm thử:**
- [ ] Người ngoài chọn câu trả lời đúng → 403; người hỏi và giảng viên của môn được
- [ ] Đưa tin nhắn của người khác thành câu hỏi → 403
- [ ] Chưa học xong mà viết kinh nghiệm → 403
- [ ] Lớp ARCHIVED → sinh viên nhận lời mời

#### Việc 11: Chợ, trang chính thức, sự kiện

**Files:** `src/market/*`, `src/feed/pages.service.ts`, `src/feed/events.service.ts`; trang `/market`, `/pages/[id]`

**Produces:** `createListing(sellerId, {title, price, category, courseId?, photos})`; `markSold(sellerId, listingId, buyerId?)`; `suggestListings(userId): Promise<Listing[]>`; `reviewSeller(reviewerId, listingId, stars)`.

**Quy tắc:** không thanh toán. Nút "Nhắn người bán" mở chat riêng và bỏ qua `messagePolicy`, nhưng vẫn tôn trọng chặn. ADMIN tạo trang và gán PageAdmin; chỉ PageAdmin đăng bài trang và sự kiện.

**Kiểm thử:**
- [ ] Đang học môn X → sách môn X đứng đầu `suggestListings`
- [ ] Không phải `buyerId` mà đánh giá → 403; đánh giá lần hai → 409
- [ ] Bị hạn chế SELL → đăng tin nhận 403
- [ ] Không phải PageAdmin đăng bài trang → 403

### CHẶNG D: HOÀN THIỆN (P3)

#### Việc 12: Cộng đồng

**Files:** `src/community/*`; trang `/community`, `/u/[id]`

**Produces:** `awardPoints(userId, reason, sourceId, points)`; `revokePoints(reason, sourceId)`; `getBadges(userId)`.

**Quy tắc:** tài liệu được từ 3 lượt đánh giá với trung bình ≥ 4 sao: 10 điểm; câu trả lời được chọn: 5; bán hàng được 4–5 sao: 3. Huy hiệu ở mốc 20, 100, 300. Phòng trọ, ở ghép, đồ thất lạc, việc làm là Classified; bạn học và gia sư là StudyPost.

**Kiểm thử:**
- [ ] Cùng `reason` và `sourceId` chỉ cộng một lần
- [ ] Tài liệu bị gỡ → điểm tương ứng bị trừ
- [ ] Tự đánh giá tài liệu của mình → 403

#### Việc 13: Trợ lý AI theo môn

**Files:** `src/ai/*`; mục Trợ lý trong `/courses/[id]`

**Consumes:** `canReadDocument`. **Produces:** `interface AiProvider { embed(texts: string[]): Promise<number[][]>; answer(question: string, chunks: {text: string; title: string}[]): Promise<string> }`; `FakeAiProvider`; `ask(userId, courseId, question): Promise<{answer, sources: {documentId, title, page?}[]}>`.

**Quy tắc:** tài liệu mới vào hàng đợi BullMQ để tách chữ, cắt khoảng 800 ký tự gối 100. Lọc quyền **trong truy vấn vector**, trước khi gọi mô hình. Nội dung tài liệu là dữ liệu, không phải chỉ dẫn cho mô hình. Chọn nhà cung cấp qua `AI_PROVIDER`, mặc định `fake` để demo không cần mạng; hỏi người dùng trước khi dùng dịch vụ trả phí.

**Kiểm thử:**
- [ ] Không trả đoạn từ tài liệu SECTION cho người ngoài lớp
- [ ] Không đoạn nào đủ gần → đúng câu `Chưa tìm thấy trong tài liệu môn học`
- [ ] Tài liệu bị gỡ không còn được dùng

#### Việc 14: Đóng gói demo

**Files:** `apps/web/public/manifest.webmanifest`, `e2e/demo.spec.ts`, `scripts/demo.ts`, `README.md`

**Produces:** `npm run demo` (xóa, migrate, seed, khởi động); seed bổ sung bài viết, tin nhắn, tài liệu, tin bán để màn hình không trống.

**Kiểm thử:**
- [ ] (E2E) Kịch bản mục 7 chạy trọn ở 1280px và 375px
- [ ] Đặt lại dữ liệu demo dưới 2 phút
- [ ] Cài được lên màn hình chính điện thoại
- [ ] README đủ để người khác chạy từ đầu

---

## 7. Kịch bản trình bày 10 phút

1. `admin` tải Excel; lớp và nhóm chat hiện ra.
2. `gv1` đăng thông báo; `sv1` thấy liền. Trường chưa duyệt OAuth thì dùng đăng nhập thử.
3. `sv1` và `sv2` nhắn tin; `gv1` chia nhóm bài tập và đặt hạn nộp.
4. `sv1` lưu tin của mình thành câu hỏi, rồi hỏi trợ lý AI và nhận nguồn.
5. `sv2` thấy giáo trình cũ được gợi ý và nhắn người bán.
6. `sv2` báo cáo một bài xấu; `mod` ẩn đi.
7. `gv1` kết thúc môn; sau khi chạy `archiveDueSections` với ngày giả định +14, nhóm chỉ đọc còn tài liệu vẫn ở trang môn.

## 8. Hỏi người dùng khi cần

Không câu nào chặn việc làm demo.

- Tên miền email giảng viên, tenant Microsoft của sinh viên (cần khi bật đăng nhập thật).
- Trường duyệt ứng dụng OAuth trên Google và Microsoft (cần khi bật đăng nhập thật).
- Mẫu Excel thật của Phòng Đào tạo (cần khi thử lớp thật; sửa tên cột ở Việc 3).
- Nhà cung cấp AI và ngân sách (Việc 13).

**Trước khi mở cho trường:** kiểm tra tải và bảo mật, sao lưu, quy định hiện hành về mạng xã hội và dữ liệu cá nhân, người vận hành và kiểm duyệt.
