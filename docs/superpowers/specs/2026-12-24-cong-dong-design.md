# Thiết kế: Cộng đồng

> Ngày: 2026-12-24 · Đã được chủ dự án duyệt ("duyệt, lập kế hoạch chi tiết đi") · Phần 2 trong 3: Hội nhóm → Cộng đồng → Cài đặt

Hướng chung đã được duyệt ("oke làm đi"): ảnh, trang chi tiết, sửa bài, lưu bài, tìm và lọc, đánh dấu "đã xong", ô riêng cho từng mục. Mục ghi **(tự quyết)** là chỗ người làm chọn thêm; muốn đổi thì cứ đổi.

## Vì sao

Cộng đồng hiện chỉ là danh sách chữ. Người tìm phòng phải đọc hết từng bài mới biết giá, người mất đồ không có chỗ ghi nơi và ngày, và bài đã xong việc vẫn nằm lẫn với bài còn mở. Người dùng thử cần tìm được thứ mình cần rồi nhắn đúng người.

Hiện trạng đọc từ mã:
- Sáu mục: Bạn học, Gia sư, Phòng trọ, Ở ghép, Đồ thất lạc, Việc làm. Bài chỉ có tiêu đề (trừ Bạn học, Gia sư) và nội dung.
- Máy chủ đã cho tác giả sửa bài nhưng giao diện chưa có nút.
- Mục đang mở không nằm trong địa chỉ trang, nên có trang chi tiết mà không sửa chỗ này thì bấm quay lại sẽ rơi về mục đầu.
- Dữ liệu demo không có bài Cộng đồng nào, sáu mục đều trống.
- Người đặt "không ai được nhắn tin" vẫn đăng bài được, nhưng ai bấm Liên hệ cũng bị từ chối.

## Làm

### Ô riêng của từng mục

Mục nào cũng có nội dung và tối đa 4 ảnh. Trừ Bạn học, mỗi bài chọn thêm **bên đăng**, vì "phòng trọ" hiện không rõ là cho thuê hay cần thuê **(tự quyết)**. Form không chọn sẵn bên nào, để khỏi đăng nhầm.

| Mục | Bên đăng | Ô bắt buộc | Ô tùy chọn |
| --- | --- | --- | --- |
| Bạn học | (không có) | | Môn học |
| Gia sư | Nhận dạy / Cần gia sư | | Môn học |
| Phòng trọ | Cho thuê / Cần thuê | Tiêu đề, khu vực, giá mỗi tháng | |
| Ở ghép | Có phòng, tìm người / Tìm chỗ ở | Tiêu đề, khu vực, giá mỗi người mỗi tháng | |
| Đồ thất lạc | Bị mất / Nhặt được | Tiêu đề, nơi, ngày | |
| Việc làm | Tuyển người / Tìm việc | Tiêu đề | Lương, nơi làm |

- Bên cần thuê, tìm chỗ ở: ô giá ghi là "Giá tối đa" và không bắt buộc.
- Lương là một số tiền kèm đơn vị: mỗi giờ, mỗi ca, mỗi tháng **(tự quyết)**. Để trống thì hiện "Lương thỏa thuận".
- Môn học: tìm được mọi môn của trường, không chỉ môn mình đang học như hiện nay, vì người cần gia sư hay hỏi môn chưa đăng ký.
- Khu vực, nơi làm và nơi mất là chữ tự gõ, tối đa 100 ký tự. Không dùng danh sách quận huyện vì địa giới đã đổi và trường có nhiều cơ sở **(tự quyết)**.
- Ngày mất hoặc nhặt được không được ở tương lai, tính theo giờ Việt Nam.
- Ô tiền dùng bàn phím chữ, hiểu `2.500.000`, `2,5tr` và `2tr5`, luôn hiện số đã hiểu ngay bên dưới. Giá thuê dưới 100.000 đồng thì hỏi lại, vì thường là gõ thiếu chữ "tr" **(tự quyết)**. Phần đọc `2tr5` nằm ở hàm dùng chung nên Chợ cũng hiểu theo.
- Đóng form khi đang viết dở thì hỏi trước khi bỏ.

### Danh sách

- Thẻ bài: ảnh đầu tiên nếu có, bên đăng, tiêu đề (hoặc vài dòng đầu của nội dung), giá hoặc lương, khu vực hoặc nơi và ngày, tên người đăng, giờ đăng. Bấm thẻ thì mở trang chi tiết.
- **Tìm:** một ô cho mỗi mục, tìm trong tiêu đề, nội dung và ô khu vực, nơi mất, nơi làm; không cần gõ dấu.
- **Lọc:** theo bên đăng ở mọi mục có bên đăng; giá từ và đến ở Phòng trọ, Ở ghép; môn học ở Bạn học, Gia sư, gồm các môn đang có bài trong mục. Có nút xóa bộ lọc.
- Lọc giá so với giá ghi trong bài, bài cần thuê thì so với giá tối đa. Bài không ghi giá thì không hiện khi đang lọc giá. "Từ" lớn hơn "đến" thì báo lỗi.
- Đổi mục thì xóa chữ tìm và bộ lọc cũ.
- Mục đang mở, chữ tìm và bộ lọc nằm trong địa chỉ trang: quay lại từ bài thì về đúng mục, đúng bộ lọc và đúng chỗ đang cuộn; gửi link cho người khác cũng ra đúng danh sách. Gõ chữ tìm không tạo thêm bước quay lại.
- Danh sách chỉ hiện bài chưa xong, mới nhất trước.
- Hai nút đầu trang: **Đã lưu** và **Bài của tôi**, mỗi nút gom bài của cả sáu mục, kể cả bài đã xong. Đã lưu xếp theo lúc lưu, Bài của tôi theo giờ đăng.
- Ở 375px phải thấy được bài đầu tiên mà không cần cuộn, và mục đang mở luôn nằm trong tầm nhìn.

### Trang chi tiết `/community/[id]`

- Đủ ảnh, mọi ô của mục đó, người đăng, giờ đăng, nhãn "Đã chỉnh sửa" nếu có.
- Người xem: **Liên hệ** (mở tin nhắn, soạn sẵn một câu nhắc tên bài), **Lưu**, báo cáo, chặn. Tác giả: **Đánh dấu đã xong**, **Sửa**, **Xóa**. Kiểm duyệt viên có thêm **Xóa** trong menu "⋯". Nút Liên hệ chuyển từ thẻ vào đây, để người ta đọc đủ bài rồi mới nhắn.
- Câu soạn sẵn của Bạn học, Gia sư nhắc tên mục và môn, vì hai mục này không có tiêu đề.
- Lời nhắc an toàn **(tự quyết)**: Phòng trọ, Ở ghép: xem phòng rồi mới đặt cọc. Việc làm: không nộp tiền để được nhận việc. Đồ thất lạc, bài nhặt được: nhờ người nhận tả đặc điểm trước khi trả; khi soạn bài thì nhắc đừng ghi hết đặc điểm, và ngay ở ô ảnh nhắc che số thẻ sinh viên, căn cước.

### Sửa, đã xong, lưu, liên hệ

- **Sửa:** mọi ô, kể cả thêm và bỏ ảnh; không đổi được mục. Ảnh bị bỏ thì xóa hẳn khi bấm Lưu. Lưu mà không đổi gì thì không ghi "Đã chỉnh sửa".
- **Đã xong:** bài rời danh sách chung và hết nút Liên hệ, ai có link vẫn đọc được với nhãn "Đã xong". Tác giả **mở lại** được, bài giữ nguyên giờ đăng **(tự quyết)**. Ai bấm Liên hệ đúng lúc bài vừa xong thì được báo "Bài này đã xong".
- **Lưu:** chỉ người lưu biết; tác giả không được báo và không thấy số lượt lưu. Bài bị xóa hay bị ẩn thì biến khỏi Đã lưu.
- **Liên hệ:** người đăng bài công khai thì người xem bài nhắn được, kể cả khi họ đặt "không ai được nhắn tin", giống Chợ hiện nay. Form đăng bài và ô "Ai được nhắn tin cho bạn" trong Cài đặt đều nói rõ điều này. Chặn nhau thì vẫn không nhắn được **(tự quyết; đây là đổi một quy tắc riêng tư, và áp dụng cả cho bài đăng từ trước)**.

### Quyền

| Việc | Tác giả | Kiểm duyệt viên | Người khác |
| --- | --- | --- | --- |
| Xem | Có | Có, trừ khi chặn nhau | Có, trừ khi chặn nhau |
| Lưu, liên hệ, báo cáo | Không, vì là bài của mình | Có, trừ khi chặn nhau | Có, trừ khi chặn nhau |
| Sửa, đánh dấu đã xong, mở lại | Có | Không | Không |
| Xóa | Có | Có, ghi nhật ký | Không |

- Hai người chặn nhau thì không thấy bài của nhau ở danh sách, Đã lưu và link trực tiếp (báo không tìm thấy). Bỏ chặn thì bài đã lưu hiện lại. Kiểm duyệt viên cũng theo quy tắc chặn như mọi người; bài bị báo cáo thì họ xử lý ở trang Kiểm duyệt.
- Bài của tài khoản đang bị khóa thì ẩn với mọi người ở danh sách, Đã lưu và link trực tiếp; mở khóa thì hiện lại như cũ. Bài đã bị báo cáo vẫn xử lý được ở trang Kiểm duyệt. (Chủ dự án quyết ngày 2026-12-24.)
- Người đang bị hạn chế đăng bài thì không đăng, sửa hay mở lại được; vẫn đánh dấu xong và xóa được.
- Ảnh theo đúng quyền xem bài, kể cả khi chặn nhau: bài bị ẩn hay xóa thì ảnh cũng hết xem được, và trình duyệt không giữ lại ảnh. Ảnh Chợ hiện không kiểm việc chặn nhau, nên không chép nguyên theo Chợ.
- Lọc từ thô tục áp dụng cho tiêu đề, nội dung và ô khu vực, nơi mất, nơi làm.
- Trang Kiểm duyệt hiện cả ảnh của bài bị báo cáo, vì hiện chỉ có tiêu đề nên không xét được ảnh xấu. Kiểm duyệt viên xem được các ảnh đó qua báo cáo, kể cả khi bài đang ẩn.

### Bài cũ và dữ liệu demo

- Bài cũ giữ nguyên nội dung, giờ đăng và báo cáo liên quan; ô mới để trống thì không hiện, không ghi "Chưa rõ". Sửa bài cũ thì phải điền các ô bắt buộc.
- Bài cũ chưa có bên đăng nên không hiện khi đang lọc theo bên đăng.
- Demo: mỗi mục ít nhất 3 bài, có bài kèm ảnh, có cả hai bên đăng, có bài đã xong. `sv1` có bài của mình và bài đã lưu.

## Không làm

- Bình luận, thả cảm xúc dưới bài: trao đổi qua tin nhắn như hiện nay.
- Bài tự hết hạn, nhắc khi có bài mới hợp ý, bản đồ, diện tích phòng, chọn giới tính người ở ghép (viết trong nội dung).
- Đặt cọc, thanh toán, nộp hồ sơ xin việc.
- Đổi Chợ, ngoài việc hiểu thêm cách gõ `2tr5`. Đưa bài Cộng đồng vào trang tìm kiếm chung cũng để sau.

## Phản mục tiêu

- Đăng một bài Bạn học đơn giản trở nên lâu hơn hiện nay.
- Bài cũ hoặc báo cáo cũ bị mất khi cập nhật.
- Người bị chặn vẫn đọc được bài hay ảnh qua link.

## Cách làm đã cân nhắc

| Cách | Được | Mất |
| --- | --- | --- |
| **Gộp hai bảng bài hiện có thành một, thêm cột cho từng loại ô (chọn)** | Sửa, lưu, đã xong, tìm, ảnh chỉ viết một lần; Đã lưu và Bài của tôi gom được sáu mục | Lúc cập nhật phải chuyển dữ liệu cũ, nên cần sao lưu trước |
| Giữ hai bảng, thêm cột vào mỗi bảng | Không phải chuyển dữ liệu | Mỗi tính năng viết hai lần; danh sách gom hai bảng khó phân trang |
| Một ô dữ liệu tự do chứa các trường riêng | Thêm trường không phải đổi bảng | Cơ sở dữ liệu không kiểm được giá trị; lọc giá chậm và dễ sai |

Ràng buộc khi chuyển: giữ nguyên mã của từng bài để báo cáo và nhật ký cũ vẫn trỏ đúng; chuyển trong một lần, hỏng giữa chừng thì trở lại như trước; sau khi chuyển số bài phải bằng nhau. Chạy bản cũ của ứng dụng trên cơ sở dữ liệu mới sẽ không được, muốn quay lại thì phục hồi bản sao lưu. Báo cáo cũ thuộc hai loại (bài học, tin rao), cả hai loại vẫn mở đúng bài trong bảng mới.

## Thứ tự làm

1. Dữ liệu và máy chủ: chuyển bảng, ô riêng, ảnh, tìm và lọc, lưu, đã xong, quyền.
2. Giao diện: danh sách, trang chi tiết, form đăng và sửa.
3. Dữ liệu demo, hướng dẫn (`huongdansudung/1-sinh-vien.md`, thư mục này chỉ có trên máy, không nằm trong git), rà soát của BA và Tester.

Nhánh `feat/cong-dong` nối từ `feat/hoi-nhom`, nên gộp sau Hội nhóm. Bước 2 dùng nút, thẻ, hộp thoại của nhánh `feat/lam-moi-giao-dien`, nhánh đó cũng đang sửa ba tệp giao diện Cộng đồng; phải thống nhất với bên đó trước khi bắt đầu bước 2, để không làm một màn hình hai lần.

## Kiểm chứng

- Chuyển dữ liệu: có bài ở cả hai bảng, một bài bị ẩn, một báo cáo; sau khi chuyển vẫn đủ và mở đúng.
- Máy chủ: ô bắt buộc theo từng mục và bên đăng, quyền ở bảng trên, chặn nhau, ảnh của bài ẩn, hai lần đăng cùng một ảnh.
- Trình duyệt ở 375px và 1280px: đăng, tìm không dấu, lọc, mở bài rồi quay lại đúng chỗ, sửa ảnh, lưu, đã xong, mở lại, liên hệ có câu soạn sẵn.
- Các bài thử của Cộng đồng được cập nhật theo quy tắc mới: ô bắt buộc, chỗ đặt nút Liên hệ, liên hệ khi tác giả tắt nhận tin. Kiểm thử của mọi phần khác giữ nguyên và vẫn đạt.

## Để người làm tự chọn

Tên bảng, cột và API; cách chia component; cách bày bộ lọc trên điện thoại; số dòng xem trước trên thẻ.
