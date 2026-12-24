# Thiết kế: Làm mới giao diện

> Ngày: 2026-12-23 · Đã được chủ dự án duyệt ("duyệt, lập kế hoạch chi tiết đi") · Bản mẫu bấm được: [ban-mau.html](2026-12-23-lam-moi-giao-dien/ban-mau.html)

Mục ghi **(tự quyết)** là chỗ người làm chọn thêm khi viết bản này, chủ dự án chưa nói tới; muốn đổi thì cứ đổi. Bản mẫu là chuẩn về hình thức và chuyển động. Chỗ nào bản mẫu khác bản này thì theo bản này.

## Vì sao

Chủ dự án muốn giao diện ngang các sản phẩm hàng đầu, từ landing page tới bên trong: trực quan, dễ nhìn, chuyển động ấn tượng mà mượt, chỗ nào chờ cũng có loading. Người làm hiểu mục đích là để người dùng thử thấy một sản phẩm hoàn chỉnh, không phải bản demo.

Hiện chưa có landing page, hộp thoại và chuyển trang hiện ra tức thì, và 34 tệp còn dùng chữ "Đang tải..." (phần lớn là chỗ chờ chưa có khung).

## Không được để xảy ra

- Đẹp hơn nhưng mất tính năng, hoặc người đang dùng không tìm thấy chỗ cũ.
- Hiệu ứng bắt người dùng phải chờ.
- Landing nói điều sản phẩm không làm được, hay bịa số liệu, lời khen.

## Các hướng đã xem xét

Ba agent mỗi người dựng một bản mẫu, phản biện chéo rồi bỏ phiếu. Chủ dự án xem bản tổng hợp và chọn menu bên trái.

| Hướng | Được | Mất | Lấy gì |
| --- | --- | --- | --- |
| Gọn, tinh tế | Sạch, sang | Trang ít nội dung trông trống | Chấm cam, trời đổi màu, tin nhắn bay lên từ ô nhập |
| Trẻ trung | Ấn tượng nhất | Nhiều màu làm chìm việc quan trọng | Chín khối ở landing, ô màu cho bài ngắn |
| Quen tay | Rõ, ít rủi ro | Ít bất ngờ | Khung chính, ô ngày hạn nộp, khung chờ, quy tắc màu cam |

Menu máy tính: **bên trái** (đã chọn) gom mọi mục về một chỗ và luôn có chữ; thanh trên thì ít việc hơn nhưng mục bị chia hai nơi. Giá phải trả: dời ô tìm kiếm và các bảng thả xuống, sửa kiểm thử khung.

## Hệ hình thức

**Màu** (biến CSS trong `globals.css`, không viết mã màu trong component)

| | Sáng | Tối |
| --- | --- | --- |
| Nền / thẻ / lớp nổi | `#f2f2f8` / `#ffffff` / `#ffffff` | `#11101a` / `#1b1a28` / `#262538` |
| Chữ / chữ phụ | `#1d1c30` / `#5b5a72` | `#edecf6` / `#aeacc4` |
| Nhận diện / liên kết | `#262262` / `#4a43b5` | `#bdb9ff` / `#a9a4ff` |
| Cam / chữ cam | `#f79421` / `#8a4700` | `#f79421` / `#ffba70` |
| Lỗi / xong | `#b3261e` / `#1d6f42` | `#ffb0a8` / `#74cf9b` |

- **Bên trong ứng dụng, cam chỉ có nghĩa "cần bạn":** hạn gần, chưa đọc, nút chính. Mục đang chọn luôn là xanh tím. Ngoại lệ duy nhất là chấm cam ở hình minh họa trống, lỗi.
- Màu tươi phủ lớn chỉ ở landing và lúc đăng nhập xong.
- Mỗi lớp có một màu trầm và một hình khối, chọn cố định theo mã lớp **(tự quyết)**, vì hệ thống không lưu màu hay hình của lớp.
- Mọi chữ đạt tương phản WCAG AA. Chữ trên nền cam luôn là xanh tím than.

**Chữ:** Hanken Grotesk, một phông cho tất cả, có bộ chữ tiếng Việt. Tệp phông nằm trong dự án để build không cần mạng **(tự quyết)**. Thân 16px, phụ 14px, nhãn thanh dưới 12px.

**Hình khối:** bo 12 cho nút và ô nhập, 16 cho thẻ, 24 cho hộp thoại. Chỉ lớp nổi mới có bóng. Vùng bấm tối thiểu 44px.

**Ô ngày:** mọi hạn nộp hiện bằng cùng một ô "thứ, ngày". Còn dưới 3 ngày thì ô chuyển cam **(tự quyết)**.

## Từng phần

### Landing

- Người chưa đăng nhập mở `/` thì thấy landing, địa chỉ vẫn là `/`. Người đã đăng nhập mở `/` thì vào bảng tin như cũ. Link tới trang bên trong vẫn dẫn qua `/login?next=...` rồi quay lại đúng trang.
- Đăng xuất hoặc hết phiên vẫn về `/login`. Trang đăng nhập có link sang landing.
- Nội dung theo thứ tự: "Cả trường một chỗ" với chín khối tính năng rơi xuống, chạm thì nảy và tự giới thiệu; "Một ngày ở trường" từ 07:00 đến 21:00, trời đổi màu theo giờ; "Bạn là ai trong lớp?" cho sinh viên và giảng viên; "Vào học thôi" và chân trang.
- Chỉ nói điều sản phẩm làm được. **Phải sửa một câu của bản mẫu:** ứng dụng không có lịch học, chỉ có hạn nộp và lịch thi, nên bỏ chữ "lịch học". Rà mọi câu còn lại trước khi đưa lên.
- Giữ dòng báo đây là bản dùng thử.

### Đăng nhập và chờ duyệt

- Chấm cam bay từ landing sang làm dấu nặng chữ "học". Nút giữ nguyên cỡ, đổi chữ "Đang đăng nhập…"; thành công thì co lại thành chấm rồi nở ra thành ứng dụng.
- Lỗi hiện ngay trên nút, không xóa điều đã nhập.
- Có đủ hai cách đăng nhập như hiện nay: mã truy cập (bản demo) và Google, Microsoft. Trang chờ duyệt theo cùng kiểu.

### Khung ứng dụng

**Máy tính (từ 1024px):** bỏ thanh trên, menu trái rộng 248px, luôn có chữ:
- Logo, ô tìm kiếm.
- Bảng tin, Tin nhắn, Lớp học, Hội nhóm, Cộng đồng, Lịch, Chợ, Thông báo, Cài đặt; thêm Kiểm duyệt, Quản trị theo vai trò. Tin nhắn và Thông báo có số chưa đọc.
- Tài khoản nằm ở đáy, luôn thấy kể cả khi menu phải cuộn. Bấm vào thì mở lên trên: trang cá nhân, đăng xuất.
- Bấm Thông báo thì mở bảng cạnh menu, có "Xem tất cả" **(tự quyết)**. Bấm Tin nhắn thì sang trang Tin nhắn.
- Danh sách chat nhanh đang nằm ở thanh trên chuyển thành nút nổi góc phải dưới, có ở mọi trang trừ Tin nhắn, để không mất tính năng chat nổi **(tự quyết)**.

**Điện thoại:** giữ thanh trên và 6 mục ở thanh dưới. Thanh trên đổi sang nền thẻ thay cho nền tím than. Mục đang mở có viên tím nhạt trượt theo. Trong một cuộc trò chuyện vẫn ẩn cả hai thanh như cũ.

### Bảng tin

- Điện thoại: hạn nộp gần nhất nằm trên cùng, không có thì ẩn. Máy tính: hạn nộp và người liên hệ ở cột phải như cũ.
- Bài ngắn (cùng điều kiện chữ to hiện nay: không ảnh, tối đa 85 ký tự, không xuống dòng) nằm trong ô màu nhạt theo chủ đề. Bài của giảng viên và trang chính thức không có ô màu.
- Giữ nguyên thẻ hướng dẫn người mới, nút báo bài mới, tên nhóm, ghim, chờ duyệt và bản sửa chờ duyệt.

### Tin nhắn

Giữ đủ tính năng hiện có. Tin của mình bay lên từ ô nhập, tin mới đẩy các tin cũ lên thay vì nhảy. Trạng thái: đang gửi, đã gửi, đã xem, lỗi kèm "Thử lại" như hiện nay.

### Lớp học

- Thẻ lớp có bìa màu và hạn nộp gần nhất. Bấm thẻ thì bìa nở thành đầu trang lớp.
- Thứ tự tab: Thông báo, Hạn nộp, Trò chuyện, Tài liệu, Thành viên, Nhóm. Mở lớp là vào Thông báo thay cho Trò chuyện. Hệ quả: vào lớp là tính đã đọc thông báo, vì hệ thống ghi "đã đọc" khi mở tab này.
- Giữ link tới trang môn học, nút Kết thúc môn, Mở lại và các dải báo lớp sắp đóng, đã lưu trữ.

### Các trang còn lại

Lịch, Chợ, Hội nhóm, Cộng đồng, Tìm kiếm, Thông báo, trang cá nhân, trang chính thức, môn học, trợ lý AI, Cài đặt, Menu: áp cùng màu, chữ, thẻ, tab, hộp thoại và loading, giữ bố cục đang có. Quản trị và Kiểm duyệt cũng vậy, không có ô màu hay độ nảy.

## Chuyển động

| Dùng cho | Thời lượng |
| --- | --- |
| Nhấn nút | 120ms |
| Menu, hộp thoại | 200ms, điện thoại trượt từ đáy 320ms |
| Chuyển trang, tab | 300–320ms, trượt nhẹ theo hướng của mục |
| Thẻ lớp nở thành trang lớp | 420ms |
| Viên chỉ mục, cảm xúc | 460–480ms, có nảy |
| Chấm bay, nút nở ra khi đăng nhập | tối đa 700ms, chỉ một lần |

- Chỉ vật nhỏ mới nảy; trang và danh sách chỉ trượt hoặc mờ. Không gì tự chạy lặp khi người dùng đang đọc.
- Bấm được ngay, không phải đợi hiệu ứng xong. Riêng lúc đăng nhập, bảng tin tải song song với hiệu ứng.
- Chỉ dùng transform và opacity; ngoại lệ là clip-path một lần ở nút đăng nhập. Khối ở landing ngừng tính khi nằm yên hoặc khuất màn.
- Dùng sẵn `<ViewTransition>` của React và CSS, không thêm thư viện. Trình duyệt không hỗ trợ thì đổi trang bình thường.
- Máy đặt giảm chuyển động: bỏ trượt, nảy, rơi; mọi thứ đứng sẵn ở vị trí cuối.

## Loading, trống, lỗi

1. **Mở trang, danh sách:** khung chờ đúng hình của nội dung thật, chỉ hiện sau 200ms để mạng nhanh không bị nháy. Không cố giữ khung chờ lâu hơn cần thiết **(tự quyết)**.
2. **Đổi trang:** bấm là có phản hồi ngay, mục trên menu sáng lên trước khi dữ liệu về.
3. **Đã có dữ liệu cũ:** hiện dữ liệu cũ, làm mới ngầm.
4. **Nút gửi:** giữ nguyên cỡ, có vòng xoay và chữ "Đang…", chặn bấm lần hai.
5. **Tệp và ảnh tải lên:** có phần trăm khi đo được. Ảnh trong bài hiện dần trên chỗ đã chừa sẵn.
6. **Trống:** nói vì sao trống và việc làm tiếp, nếu có.
7. **Lỗi:** nói cái gì hỏng, có "Thử lại". Chấm cam lăn ra khỏi vòng tròn, thử lại thì lăn về. Lỗi của ô nhập nằm cạnh ô đó.
8. Trình đọc màn hình được báo khi đang tải và khi có lỗi.

Xong khi không còn chỗ nào chỉ có chữ "Đang tải..." trơ trọi.

## Không làm

- Không thêm hay bớt tính năng, không đổi API hay cơ sở dữ liệu.
- Không dùng logo trường, không chép tài sản của sản phẩm khác.
- Không dựng con lật đật, không đưa thanh điều khiển của bản mẫu vào sản phẩm.
- Không thiết kế lại riêng trang quản trị và kiểm duyệt.

## Thứ tự làm

Mỗi phần chạy được và xem được ngay khi xong.

1. **Nền tảng:** màu, chữ, nút, thẻ, tab, hộp thoại, khung chờ, trống, lỗi.
2. **Landing, đăng nhập, chờ duyệt.**
3. **Khung ứng dụng và bảng tin.**
4. **Tin nhắn.**
5. **Lớp học và các trang còn lại,** kèm rà hết chỗ chờ.
6. **Kiểm chứng và tài liệu:** chụp lại ảnh trong `huongdansudung/`, cập nhật README và mục màu của bản thiết kế 2026-12-08.

Bắt đầu sau khi phần Hội nhóm đang sửa dở được commit, trên một nhánh riêng, vì hai việc sửa chung nhiều tệp.

## Kiểm chứng

- Kiểm thử hiện có vẫn đạt. Giữ `data-testid` và tên nút đang dùng. Các kiểm thử buộc phải sửa vì hành vi đổi:
  - `login.spec.ts`: chưa đăng nhập mở `/` thì thấy landing thay vì `/login`.
  - `shell.spec.ts`: màu thanh trên và mục đang chọn; trên máy tính, tab ở thanh trên thay bằng menu trái.
- Kiểm thử mới: landing với người chưa và đã đăng nhập; menu trái ở 1024, 1280 và 1440px; bảng thông báo và chat nhanh; khung chờ hiện khi mạng chậm; lỗi rồi "Thử lại" được; chế độ giảm chuyển động.
- Xem ảnh mọi trang ở 375px và 1280px, sáng và tối. Không tràn ngang từ 320 đến 1920px.
- Giả lập CPU chậm 4 lần: 95% khung hình trong 17ms khi cuộn landing, mở lớp và gửi tin. Bản mẫu đã đạt mức này ở landing và mở lớp; gửi tin chưa đo.
- Thử trên ít nhất một điện thoại Android và một iPhone thật. Bản mẫu mới chỉ thử trên Chromium. Người làm không có máy thật nên cần chủ dự án mở giúp.

## Để người làm tự chọn

Cách chia component, tên biến, cách dựng khung chờ cho từng trang, và cách mô phỏng khối rơi, miễn là giống bản mẫu và đạt các mức ở trên.
