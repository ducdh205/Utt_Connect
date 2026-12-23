# Thiết kế: Tải bài trên bảng tin

> Ngày: 2026-12-23 · Đã được chủ dự án duyệt ("làm đi") · Cỡ việc: nhỏ

## Vì sao

Bảng tin đã có cuộn vô hạn (20 bài mỗi lần, con trỏ `createdAt|id`). Còn bốn chỗ gây khó chịu: không biết có bài mới, ảnh phải tải lại, ảnh làm nhảy trang, lỗi tải tiếp khó thấy.

## Làm

1. **Nút "↑ Có N bài viết mới"** nổi trên bảng tin. Bấm mới lên đầu và tải bài; bài mới không tự chen vào lúc đang đọc hay khi quay lại trang. Hỏi máy chủ 60 giây một lần, chỉ khi bảng tin đang mở và thẻ trình duyệt đang hiện. Quá 99 bài thì ghi "Có hơn 99 bài viết mới". Đang lọc chủ đề thì chỉ đếm bài thuộc chủ đề đó.
2. **Trình duyệt giữ ảnh bài viết** trong 1 ngày. Ảnh trong chat và mọi tệp khác vẫn `no-store`.
3. **Chừa sẵn chỗ** cho bài có một ảnh theo đúng tỉ lệ ảnh. Bài hai ảnh trở lên đã có khung cố định.
4. **Lỗi tải tiếp** hiện ở cuối danh sách kèm nút "Thử lại"; không tự gọi lại liên tục.

Vẫn xếp mới nhất trước.

## Không làm

Xếp bài theo sở thích; đẩy bài mới qua socket; đổi cách tải ảnh trong chat; tính lại kích thước cho ảnh đã tải lên trước đây.

## Cách làm đã cân nhắc

| Cách | Được | Mất |
| --- | --- | --- |
| **Hỏi số bài mới mỗi 60 giây (chọn)** | Đơn giản, một câu đếm có chỉ mục | Trễ tối đa khoảng 1 phút |
| Đẩy qua socket | Tức thời | Mỗi bài phải gửi tới mọi người đang nối; bảng tin không cần nhanh như chat |
| Tự tải lại danh sách | Không cần API mới | Bài chen vào lúc đang đọc, tải lại mọi trang đã cuộn |

## Hệ quả đã chấp nhận

- Ảnh của bài đã xóa có thể còn trong trình duyệt của người từng xem tối đa 1 ngày. Có `Vary: Cookie` để tài khoản khác trên cùng trình duyệt không dùng lại ảnh đã lưu.
- Bảng tin không còn tự tải lại khi mở lại trang, nên thả cảm xúc, sửa, bình luận, xóa phải ghi vào bộ nhớ đệm.
- Bài bị kiểm duyệt gỡ có thể còn hiện trên bảng tin đang mở cho tới lần tải lại.
- Cần một migration chỉ thêm hai cột cho phép rỗng: `Attachment.width`, `Attachment.height`.
