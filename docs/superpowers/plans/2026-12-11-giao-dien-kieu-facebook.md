# Kế hoạch: Làm lại giao diện theo bố cục mạng xã hội quen thuộc (kiểu Facebook)

> Ngày: 2026-12-11 · Nhánh đề xuất: `feat/ui-social-layout` (tách từ `feat/demo` sau khi commit các thay đổi đang dở)

## 0. Mục tiêu và giới hạn

**Mục tiêu**: người dùng đã quen Facebook mở UTT Connect là biết ngay chỗ nào làm gì: thanh trên cố định có tab giữa, bảng tin 3 cột, ô "Bạn đang nghĩ gì?", thẻ bài viết có avatar + thanh hành động, trang cá nhân có ảnh bìa, Messenger hai/ba cột với bong bóng tròn.

**Giữ nguyên**
- Bảng màu UTT trong spec (`brand #262262`, `accent #f79421`…) và quy tắc tương phản WCAG AA. Chỉ học **bố cục và cách tương tác**, không dùng logo, xanh `#1877F2`, tên hay biểu tượng thương hiệu của Facebook.
- Mọi `data-testid` và tên nút mà e2e đang dùng (`post`, `message`, `conversation-item`, `topbar`, `side-nav`, `bottom-nav`, `bell-badge`, `thread-title`, nút `Gửi`, `Đăng xuất`…). Nếu buộc phải đổi thì sửa e2e trong cùng commit.
- Vùng bấm ≥ 44px, chữ thân 16px, `safe-area-inset-bottom`.

**Không làm trong đợt này**: story/reels, nhiều loại cảm xúc (chỉ có 1 reaction ở API), chia sẻ bài, video, chế độ tối.

## 1. Hiện trạng (đã đọc code)

| Phần | Hiện tại | Vấn đề so với kỳ vọng |
| --- | --- | --- |
| Shell ([AppShell.tsx](../../../apps/web/components/shell/AppShell.tsx)) | Desktop: thanh bên nền brand + nội dung 680px. Mobile: TopBar + BottomNav 6 mục | Không có thanh trên trên desktop, không có tìm kiếm, không có cột phải |
| Bảng tin ([FeedView.tsx](../../../apps/web/components/feed/FeedView.tsx)) | Tiêu đề "Bảng tin", chip chủ đề, nút nổi "+" | Không có ô soạn bài đầu trang |
| Thẻ bài ([PostCard.tsx](../../../apps/web/components/feed/PostCard.tsx)) | Tên, nhãn chủ đề, ♥/💬 có số | Không avatar, không thanh hành động chia đều, bình luận mở dialog riêng |
| Soạn bài ([PostComposer.tsx](../../../apps/web/components/feed/PostComposer.tsx)) | Dialog: select chủ đề, textarea, thêm ảnh | Thiếu phần đầu có avatar + tên, chủ đề nên là chip |
| Tin nhắn ([ChatLayout.tsx](../../../apps/web/components/chat/ChatLayout.tsx), [Thread.tsx](../../../apps/web/components/chat/Thread.tsx)) | 2 cột, thẻ hội thoại có viền, header nền brand | Danh sách không avatar, không ô tìm, không có cột thông tin; không có chat nhanh |
| Trang cá nhân ([u/[id]/page.tsx](../../../apps/web/app/(main)/u/[id]/page.tsx)) | Một thẻ: tên, vai trò, khoa, huy hiệu | Không bìa, không avatar, không tab, không bài viết của người đó, không nút Nhắn tin |
| Dữ liệu | Không có `avatarUrl`/`coverUrl`/`bio`; không có API bài viết theo người | Cần thêm ở backend nếu muốn ảnh thật |

## 2. Hệ thống giao diện dùng chung (làm trước)

**Token mới** trong `app/globals.css` + `tailwind.config.ts` (vẫn không mã màu cứng trong component):
- `--hover: #f0f2f5`-tương đương trong tông UTT (ví dụ `#eef0f5`) cho nền hover/nút xám; `--canvas` giữ `#f5f5f5` hoặc chỉnh `#f0f2f5`.
- `--brand-soft` (nền nhạt của brand, ví dụ `#e8e8f3`) cho tab đang chọn, bong bóng chip.
- Bóng đổ thẻ: `shadow-[0_1px_2px_rgb(0_0_0/0.1)]` thay cho viền `border-line` → thẻ phẳng, bo `rounded-lg`.

**Component mới trong `components/ui/`**
| Component | Ghi chú |
| --- | --- |
| `Avatar` | Ảnh nếu có, không thì chữ cái đầu trên nền màu suy từ hash id (chọn từ vài màu đạt tương phản). Kích thước `xs 24 / sm 32 / md 40 / lg 168`. Chấm xanh online (tùy chọn) |
| `Card` | Nền surface, bo 8px, bóng nhẹ |
| `IconButton` | Tròn 36–40px, nền `hover`, dùng ở thanh trên |
| `MenuPopover` | Menu thả xuống (tài khoản, thông báo, "…" của bài) – dùng `popover` gốc hoặc dialog |
| `Tabs` | Gạch chân accent dưới tab chọn (trang cá nhân, lớp học) |
| `Skeleton` | Khung xám khi tải, thay chữ "Đang tải..." |

## 3. Khung trang (Shell)

### Desktop ≥ 1024px
```
┌──────────────────────────────────────────────────────────────────────┐
│ (UTT) [🔍 Tìm trên UTT Connect]   🏠  🎓  🛒  👥  📅      💬  🔔  (A)│  thanh trên 56px, nền surface, cố định
├───────────────┬──────────────────────────────────┬───────────────────┤
│ (A) Tên mình  │                                  │ Hạn nộp sắp tới   │
│ 👥 Cộng đồng  │        nội dung giữa             │ ─────────────     │
│ 🎓 Lớp học    │        max 680px                 │ Liên hệ / nhóm    │
│ 📅 Lịch       │                                  │ (B) Bạn B   •     │
│ 🛒 Chợ        │                                  │ (C) Lớp INT1340   │
│ 📄 Tài liệu…  │                                  │                   │
│ cột trái 280px│                                  │ cột phải 280–360px│
└───────────────┴──────────────────────────────────┴───────────────────┘
```
- **TopBar mới** (thay cả `SideNav` nền brand): trái = logo UTT tròn + ô tìm kiếm (dẫn tới `/people?q=`), giữa = tab biểu tượng (Bảng tin, Lớp học, Chợ, Cộng đồng, Lịch) có gạch chân accent khi chọn + tooltip, phải = nút tròn Tin nhắn (popover danh sách hội thoại gần nhất + "Xem tất cả"), Thông báo (popover + `bell-badge`), Avatar (menu: Trang cá nhân, Cài đặt, Quản trị/Điều hành theo vai trò, Đăng xuất).
- **Cột trái** (`LeftRail`): hồ sơ của mình ở đầu, rồi các lối tắt; chỉ hiện ở `/` và vài trang danh sách; ẩn < 1280px.
- **Cột phải** (`RightRail`): "Hạn nộp sắp tới" (tái dùng `DeadlineList`), "Người liên hệ" = hội thoại DIRECT gần nhất; bấm mở chat nhanh (giai đoạn 6). Ẩn < 1100px.
- Trang chat, trang cá nhân, chi tiết lớp dùng bố cục riêng (không 3 cột).
- Giữ `data-testid="side-nav"` cho cột trái hoặc cập nhật `e2e/shell.spec.ts`.

### Mobile < 1024px
- Thanh trên: logo/chữ "UTT Connect" bên trái, phải là 🔍 và 💬 (tin nhắn chuyển lên đây như app di động).
- Hàng tab dưới thanh trên **hoặc** BottomNav (giữ BottomNav vì đã có e2e): Bảng tin · Lớp · Chợ · Thông báo · Menu (☰). Mục "Menu" mở trang lưới lối tắt + hồ sơ + Đăng xuất (thay `/settings` làm "Cá nhân").
- Thanh trên tự ẩn khi cuộn xuống, hiện khi cuộn lên (tùy chọn, làm cuối).

**Tệp**: `components/shell/{AppShell,TopBar,BottomNav,nav-items}.tsx`, mới `LeftRail.tsx`, `RightRail.tsx`, `AccountMenu.tsx`, `NotificationsPopover.tsx`, `MessengerPopover.tsx`; `app/(main)/menu/page.tsx`.

## 4. Bảng tin (trang chủ)

1. Bỏ tiêu đề "Bảng tin" (tab đã cho biết vị trí).
2. **Ô "Bạn đang nghĩ gì, {tên}?"** ở đầu: Avatar + ô giả dạng pill → bấm mở `PostComposer`; hàng dưới có nút "Ảnh" (mở composer và bật chọn ảnh ngay), "Chủ đề". Bỏ nút nổi "+" trên desktop, giữ trên mobile hoặc bỏ hẳn (đề xuất bỏ, ô soạn đã đủ).
3. Chip chủ đề chuyển thành hàng cuộn ngang dưới ô soạn, kiểu pill nền `hover`, chip chọn nền `brand-soft` chữ brand.
4. Skeleton 2–3 thẻ khi tải; "Bạn đã xem hết bài viết" giữ nguyên.

## 5. Thẻ bài viết

```
┌───────────────────────────────────────────┐
│ (A) Nguyễn Văn A                     ⋯  ✕ │
│     2 giờ · Học tập                       │
│ Nội dung…  (dài > 5 dòng thì "Xem thêm")  │
│ [ảnh full-bleed, lưới 1/2/3/4 kiểu FB]    │
│ ♥ 12                       3 bình luận    │
│ ───────────────────────────────────────── │
│   ♡ Thích        💬 Bình luận             │
│ ───────────────────────────────────────── │
│ (B) Bình luận mới nhất…                   │
│ (A) [Viết bình luận…              ➤]     │
└───────────────────────────────────────────┘
```
- Avatar + tên là link tới `/u/{id}` (hoặc trang `/pages/{id}`); dòng phụ: thời gian · chủ đề.
- Gom "Báo cáo / Chặn / Xóa" vào **một** menu "⋯" (`SafetyMenu` + nút xóa). Giữ nhãn "Xóa bài viết" cho e2e.
- Ảnh tràn lề thẻ; lưới 3 ảnh = 1 lớn + 2 nhỏ; 4 ảnh = 2×2; bấm ảnh mở lightbox.
- Dòng thống kê `like-count`, `comment-count` (giữ testid) tách khỏi thanh hành động; thanh hành động 2 nút chia đều, nền hover xám.
- **Bình luận nội tuyến**: bấm "Bình luận" mở phần bình luận ngay dưới thẻ (2 bình luận gần nhất + "Xem thêm bình luận" + ô nhập bo tròn). `CommentsSheet` chuyển thành `CommentSection` dùng lại logic query; trên mobile vẫn có thể mở toàn màn hình.
- "Xem thêm" cho nội dung dài (line-clamp 5).

## 6. Tạo bài viết

- Dialog giữa màn hình rộng ~500px (mobile: toàn màn hình), tiêu đề "Tạo bài viết" giữa, nút ✕ tròn bên phải.
- Phần đầu: Avatar + tên + **chip chủ đề** (bấm mở danh sách chủ đề, thay `<select>`).
- Textarea không viền, chữ lớn (20px khi ít chữ, 16px khi dài), placeholder "{tên} ơi, bạn đang nghĩ gì thế?".
- Ảnh xem trước dạng lưới giống thẻ bài, nút ✕ trên từng ảnh.
- Hộp "Thêm vào bài viết của bạn" có biểu tượng Ảnh; hỗ trợ kéo thả ảnh và dán ảnh từ clipboard.
- Nút "Đăng" rộng hết chiều ngang, nền accent chữ brand, mờ khi trống.
- Đóng khi đang có nội dung → hỏi "Bỏ bài viết?".
- Áp dụng cùng khung cho `community/PostComposer.tsx` và `market/ListingComposer.tsx` (tách `ComposerDialog` dùng chung).

## 7. Tin nhắn (Messenger)

### Trang `/chat`
```
┌──────────────────┬───────────────────────────────┬─────────────────┐
│ Đoạn chat   ✎    │ (B) Bạn B            📞? ⓘ    │   (B) lớn       │
│ [🔍 Tìm…]        │                               │   Bạn B         │
│ [Tất cả][Chưa đọc][Nhóm]                          │ ▸ Thông tin lớp │
│ (B) Bạn B   9:41 │  (B) ╭──────────╮             │ ▸ Tin đã ghim   │
│     Ok nhé  •    │      │ Bài 3…   │             │ ▸ File đã gửi   │
│ (C) INT1340      │      ╰──────────╯             │ ▸ Chặn/Báo cáo  │
│     A: Mai nộp   │            ╭─────────────╮    │                 │
│                  │            │ Trên LMS nhé│    │                 │
│                  │            ╰─────────────╯ ✓  │                 │
│                  │ (+) 🖼 📊 [Aa………………] 😀  ➤   │                 │
└──────────────────┴───────────────────────────────┴─────────────────┘
  360px                linh hoạt                       300px, bật/tắt bằng ⓘ
```
- Chat chiếm toàn bộ chiều cao dưới thanh trên (bỏ giới hạn 960px và mẹo `left-1/2 translate`).
- Danh sách: không viền thẻ, mỗi dòng Avatar 56px + tên + xem trước · thời gian; chưa đọc = tên đậm + chấm accent (vẫn giữ `unread-badge`); hội thoại đang mở nền `brand-soft`. Ô tìm lọc theo tên phía client; bộ lọc Tất cả/Chưa đọc/Nhóm.
- Header khung tin: nền surface thay vì brand, Avatar + tên + dòng phụ (số thành viên / "Lớp học phần"). Nút ⓘ mở **cột thông tin bên phải** (desktop) thay cho khối thả xuống hiện tại.
- Bong bóng: bo 18px, gom tin liên tiếp cùng người (bo góc trong nhỏ lại, chỉ hiện avatar ở tin cuối nhóm), mốc thời gian ở giữa khi cách > 15 phút, "Đã xem/đã gửi" chỉ ở tin cuối. Của mình: nền brand chữ trắng (giữ spec).
- Composer: ô nhập bo tròn nền `hover`, các nút đính kèm/bình chọn bên trái thu gọn khi đang gõ, nút gửi accent. Giữ tên nút "Gửi".
- **Chat nhanh (giai đoạn sau)**: popover 💬 trên thanh trên + cửa sổ chat nổi góc dưới phải khi bấm từ cột phải/popover (tối đa 2 cửa sổ), dùng lại `Thread` ở chế độ `compact`.
- Mobile: giữ hai màn (danh sách → khung tin), header khung tin có ← , avatar, tên.

## 8. Trang cá nhân `/u/[id]`

```
┌──────────────────────────────────────────────┐
│           ảnh bìa (gradient brand nếu trống) │
│  (  A  )                                     │
│  Nguyễn Văn A                [💬 Nhắn tin] [⋯]│
│  Sinh viên · Khoa CNTT · huy hiệu…           │
├──────────────────────────────────────────────┤
│ [Bài viết] [Giới thiệu] [Lớp học] [Tài liệu]  │
├──────────────┬───────────────────────────────┤
│ Giới thiệu   │ (ô "Bạn đang nghĩ gì" nếu là  │
│ 🎓 Khoa…     │  trang của mình)              │
│ 🏅 Huy hiệu  │ thẻ bài viết của người này…   │
└──────────────┴───────────────────────────────┘
```
- Avatar lớn đè lên mép bìa; tên 32px; nút **Nhắn tin** (tạo/mở hội thoại DIRECT như `/people` đang làm) và "⋯" (SafetyMenu). Trang của mình: nút "Chỉnh sửa trang cá nhân".
- Tab **Bài viết** cần API mới. Tab Giới thiệu dùng dữ liệu đã có.
- `/settings` vẫn tồn tại, vào từ menu Avatar.

**Backend cần thêm (nhỏ)**
| Việc | Chi tiết |
| --- | --- |
| `GET /users/:id/posts?cursor=` | Phân trang giống `/feed`, lọc theo `authorId`, tôn trọng chặn/ẩn |
| `avatarId`, `coverId`, `bio` trên `User` | Migration Prisma, trả về trong `GET /users/:id`, `GET /me`, và `author` của `PostDto`/`CommentDto`/`MessageDto`/`ConversationDto` (thêm `avatarUrl?`) |
| `PATCH /me/profile` | Đổi bio, avatar, bìa (tái dùng `/uploads` cho ảnh) |
Nếu chưa muốn đổi backend: giai đoạn 1–5 chạy với avatar chữ cái, bìa gradient, tab Bài viết ẩn.

## 9. Các trang còn lại (áp dụng cùng ngôn ngữ thiết kế)

| Trang | Thay đổi chính |
| --- | --- |
| Thông báo | Popover trên desktop; trang riêng trên mobile. Mỗi dòng Avatar + biểu tượng loại nhỏ ở góc, chưa đọc nền `brand-soft` + chấm accent; tab Tất cả/Chưa đọc |
| Lớp học, Cộng đồng, Trang (`/pages/[id]`) | Bố cục kiểu "Nhóm": bìa + tên + tab (Thảo luận/Thành viên/Hạn nộp/Tài liệu), dùng `Tabs` chung |
| Chợ | Lưới thẻ sản phẩm ảnh vuông (2 cột mobile, 3–4 desktop), cột trái bộ lọc; chi tiết: ảnh lớn trái, thông tin + "Nhắn người bán" phải |
| Tìm người | Kết quả dạng danh sách Avatar + tên + nút Nhắn tin; ô tìm trên thanh trên dẫn tới đây |
| Đăng nhập | Bố cục hai cột: trái logo + khẩu hiệu, phải thẻ đăng nhập (mobile xếp dọc) |

## 10. Thứ tự làm (mỗi giai đoạn một PR/commit, chạy được độc lập)

| # | Giai đoạn | Tệp chính | Kiểm tra |
| --- | --- | --- | --- |
| 1 | Token + `Avatar`, `Card`, `IconButton`, `MenuPopover`, `Tabs`, `Skeleton` | `globals.css`, `tailwind.config.ts`, `components/ui/*` | `tsc`, xem nhanh trên `/` |
| 2 | Shell mới: TopBar desktop/mobile, LeftRail, RightRail, menu tài khoản, BottomNav mới, `/menu` | `components/shell/*` | `e2e/shell.spec.ts`, `notifications.spec.ts`; chụp 375/1024/1440px |
| 3 | Bảng tin + thẻ bài + bình luận nội tuyến | `components/feed/*` | `feed.spec.ts`, `pages.spec.ts`, `moderation.spec.ts` |
| 4 | Dialog tạo bài dùng chung | `feed/PostComposer`, `community/PostComposer`, `market/ListingComposer` | `feed.spec.ts`, `upload.spec.ts`, `community.spec.ts`, `market.spec.ts` |
| 5 | Messenger 3 cột, bong bóng gom nhóm, header/composer mới | `components/chat/*` | `chat.spec.ts`, `class-tools.spec.ts` |
| 6 | Backend hồ sơ (API bài viết theo người, avatar/bìa/bio) | `apps/api/src/users`, `feed`, Prisma, `packages/shared` | `apps/api/test`, e2e mới cho hồ sơ |
| 7 | Trang cá nhân mới | `app/(main)/u/[id]`, `settings` | e2e mới `profile.spec.ts` |
| 8 | Thông báo, Lớp/Cộng đồng/Trang, Chợ, Tìm người, Đăng nhập | các trang tương ứng | toàn bộ e2e + `shots.spec.ts` cập nhật ảnh |
| 9 | Chat nhanh nổi + popover tin nhắn, thanh trên tự ẩn | `shell/*`, `chat/Thread` | thủ công + e2e chat |

Ước lượng: 1–2 (1 ngày), 3–4 (1 ngày), 5 (1 ngày), 6–7 (1 ngày), 8–9 (1–2 ngày).

## 11. Rủi ro và lưu ý

- **Thay đổi đang dở** trên `feat/demo` (`Composer.tsx` đã stage, `MarketView.tsx`, `login/page.tsx`…) đụng đúng các tệp sẽ sửa: commit hoặc stash trước khi bắt đầu.
- Next.js trong repo là bản mới có thay đổi phá vỡ (xem `apps/web/AGENTS.md`): đọc `node_modules/next/dist/docs/` trước khi dùng API mới (ví dụ parallel routes cho popover).
- Popover/dialog phải bẫy focus và đóng bằng Esc; tab giữa thanh trên cần `aria-label` vì chỉ có biểu tượng.
- Màu avatar chữ cái phải đạt tương phản ≥ 4.5:1 với chữ trắng.
- Không sao chép tài sản thương hiệu Facebook (logo, tên, biểu tượng riêng, màu xanh đặc trưng).

## 12. Đã chốt (2026-12-11)

1. Giữ bảng màu UTT.
2. Làm luôn backend hồ sơ (avatar/bìa/bio, bài viết theo người).
3. Mobile giữ BottomNav.
4. Có làm chat nhanh nổi (giai đoạn 9).
