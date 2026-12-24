# Thiết kế: Hội nhóm

> Ngày: 2026-12-23 · Đã được chủ dự án duyệt ("oke làm đi") · Phần 1 trong 3: Hội nhóm → Cộng đồng → Cài đặt

Mục ghi **(tự quyết)** là chỗ người làm chọn thêm khi viết bản này, chủ dự án chưa nói tới; muốn đổi thì cứ đổi.

## Vì sao

Người dùng thử cần thấy đây là một mạng xã hội thật, có lý do quay lại ngoài giờ học (cách hiểu của người làm, chủ dự án đã đọc và không sửa). Hiện chỉ có nhóm bài tập trong lớp; sinh viên không tự lập được nhóm nào.

## Làm

**Lập nhóm:** ai đăng nhập cũng lập được, dùng ngay, không chờ duyệt. Người lập là trưởng nhóm. Nhóm rác xử lý qua báo cáo.

**Ba kiểu nhóm**

| | Công khai | Riêng tư | Ẩn |
| --- | --- | --- | --- |
| Thấy trong Khám phá, tìm kiếm | Có | Có | Không |
| Người ngoài xem trang giới thiệu | Có | Có | Không (báo không tìm thấy) |
| Người ngoài xem bài, ảnh, thành viên | Có | Không | Không |
| Cách vào | Vào ngay | Xin vào, chờ duyệt | Chỉ bằng lời mời |

Chỉ thành viên mới đăng bài, bình luận, thả cảm xúc, kể cả ở nhóm công khai.

**Trang `/groups`:** hai thẻ *Khám phá* (có tìm theo tên) và *Nhóm của tôi* (nhóm đã vào, lời mời, yêu cầu đang chờ), nút *Tạo nhóm*.

**Trang `/groups/[id]`:** ảnh bìa, tên, kiểu nhóm, số thành viên; các thẻ *Bài viết*, *Giới thiệu* (mô tả, nội quy), *Thành viên*, *Ảnh*, *Quản lý* (chỉ trưởng và phó nhóm).

**Quyền**

| Việc | Trưởng nhóm | Phó nhóm | Thành viên |
| --- | --- | --- | --- |
| Sửa thông tin, ảnh bìa, kiểu nhóm, bật tắt duyệt bài | Có | Không | Không |
| Phong, bỏ phó nhóm; chuyển quyền; giải tán | Có | Không | Không |
| Duyệt thành viên, duyệt bài, ghim, xóa bài | Có | Có | Không |
| Mời ra, cấm, bỏ cấm | Có | Có, trừ trưởng và phó nhóm khác | Không |
| Mời người vào | Có | Có | Chỉ ở nhóm công khai **(tự quyết)** |

- Trưởng nhóm phải chuyển quyền trước khi rời. Còn một mình thì giải tán.
- Người bị cấm không vào lại, không xin vào và không được mời. Bỏ cấm thì thành người ngoài.
- Bật duyệt bài: bài của thành viên thường chờ duyệt; bài của trưởng, phó nhóm lên ngay. Người viết thấy bài của mình đang chờ.
- Sửa bài đã lên cũng phải duyệt lại (chủ dự án quyết ngày 2026-12-23), trừ bài của trưởng, phó nhóm. Chỉ bản sửa phải chờ: mọi người vẫn thấy bài cũ cùng bình luận, cảm xúc và ghim; chỉ người viết và trưởng, phó nhóm biết có bản sửa. Duyệt thì nội dung mới thay nội dung cũ và bài giữ nguyên giờ đăng, không nhảy lên đầu. Từ chối thì chỉ bỏ bản sửa, bài cũ còn nguyên. Mỗi bài có nhiều nhất một bản sửa đang chờ. Trưởng, phó chỉ duyệt được đúng bản họ đang nhìn.
- Chỉ thành viên mới sửa được bài của mình trong nhóm. Đã rời, bị mời ra hoặc bị cấm thì không sửa được nữa, chỉ xóa được; bản sửa gửi trước đó vẫn duyệt hoặc từ chối được.
- Ghim tối đa 3 bài, nằm đầu thẻ Bài viết **(tự quyết)**.

**Bài trong nhóm ở nơi khác**
- Bảng tin và số "bài viết mới": chỉ hiện với thành viên của nhóm, kể cả nhóm công khai. Bài ghi rõ tên nhóm.
- Tìm kiếm: người ngoài chỉ tìm ra bài của nhóm công khai.
- Trang cá nhân: không hiện bài trong nhóm **(tự quyết)**.
- Ảnh theo đúng quyền xem bài. Ảnh của nhóm riêng tư và ẩn không lưu lại trong trình duyệt, để rời nhóm là hết xem được.

**Kiểm duyệt:** thêm báo cáo cả nhóm. Kiểm duyệt viên không vào xem được nhóm riêng tư hay ẩn; họ chỉ thấy đoạn trích của nội dung bị báo cáo. Ẩn một nhóm thì mọi người không mở được nhóm và bài của nó; bỏ ẩn thì trở lại như cũ.

**Giải tán là mất hẳn:** xóa nhóm, thành viên, bài, bình luận, ảnh. Trước đó phải hiện cảnh báo nói rõ những thứ sẽ mất và bắt gõ lại tên nhóm **(tự quyết: gõ lại tên)**. Không có chế độ xem lại nhóm cũ. Nhật ký chỉ giữ tên nhóm và người giải tán.

**Thông báo:** có người xin vào, bài chờ duyệt (gửi trưởng, phó nhóm); được duyệt vào, được mời, bài được duyệt hoặc bị từ chối, được phong phó nhóm hoặc trưởng nhóm (gửi người liên quan). Bài mới trong nhóm không gửi thông báo.

**Dữ liệu demo:** 4 nhóm có sẵn thành viên và bài: 2 công khai, 1 riêng tư, 1 ẩn. `sv1` là trưởng một nhóm và có yêu cầu đang chờ duyệt.

## Các quyết định nhỏ (tự quyết)

- Không nới quyền xem: nhóm riêng tư hoặc ẩn không đổi thành công khai được, vì bài cũ sẽ lộ. Các hướng đổi khác đều được.
- Bài được duyệt lần đầu lấy giờ duyệt làm giờ đăng, để hiện đúng chỗ trên bảng tin.
- Đổi từ riêng tư sang công khai không có, nên yêu cầu chờ chỉ mất khi được duyệt, bị từ chối hoặc người xin tự hủy.
- Hai người chặn nhau thì không mời nhau vào nhóm được. Chặn không đẩy ai ra khỏi nhóm chung.
- Người đang bị hạn chế đăng bài thì không lập nhóm được.
- Rời nhóm hay bị mời ra: bài đã đăng vẫn ở lại nhóm.
- Tên tối đa 100 ký tự, mô tả 1000, nội quy 3000. Trùng tên được phép.

## Không làm

Nhóm chat riêng, sự kiện và thống kê của nhóm; câu hỏi khi xin vào; thông báo bật tắt theo từng nhóm (nằm ở phần Cài đặt); xóa bình luận bởi trưởng nhóm (bình luận hiện chưa ai xóa được, chỉ báo cáo).

## Phản mục tiêu

- Người ngoài đọc được bài, ảnh, bình luận hay tên thành viên của nhóm riêng tư qua bất kỳ đường nào: bảng tin, tìm kiếm, link trực tiếp, thông báo, ảnh.
- Người dùng lẫn Hội nhóm với nhóm bài tập trong lớp.
- Nhóm không có trưởng nhóm, hoặc có hai trưởng nhóm.

## Cách làm đã cân nhắc

| Cách | Được | Mất |
| --- | --- | --- |
| **Bảng nhóm riêng, bài dùng chung bảng bài viết (chọn)** | Dùng lại nguyên soạn bài, bình luận, cảm xúc, ảnh, báo cáo | Mọi chỗ đọc bài phải qua cùng một điều kiện quyền xem |
| Mở rộng Trang chính thức | Ít bảng mới | Trang do quản trị viên lập và không có thành viên; hai thứ khác nghĩa bị trộn |
| Bảng bài viết riêng cho nhóm | Bảng tin cũ không đụng tới | Chép lại bình luận, cảm xúc, ảnh, báo cáo; trộn vào bảng tin khó phân trang |

Vì chọn cách một, điều kiện "ai xem được bài này" chỉ viết ở **một chỗ** và mọi truy vấn bài đi qua đó.

## Hệ quả đã chấp nhận

- Trưởng nhóm bị khóa tài khoản thì phó nhóm vẫn duyệt và xóa bài được, nhưng không ai đổi được cài đặt nhóm cho tới khi mở khóa.
- Giải tán nhóm đang bị báo cáo thì nội dung bị báo cáo cũng mất; báo cáo vẫn còn với dòng "đã bị ẩn hoặc gỡ".
- Cần một migration chỉ thêm bảng và cột; bài cũ không đổi.
- Phần này sửa cùng chỗ với "bài mới" trên bảng tin; hành vi hiện có của bảng tin phải giữ nguyên.
