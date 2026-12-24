# Thiết kế: Cài đặt

> Ngày: 2026-12-24 · BA đã phản biện một lượt · Chờ chủ dự án duyệt · Phần 3 trong 3: Hội nhóm → Cộng đồng → Cài đặt

Hướng chung đã được duyệt từ đầu ("oke làm đi"): chia mục tài khoản, riêng tư, thông báo theo loại và theo từng nhóm, giao diện và cỡ chữ, thiết bị đăng nhập, người đã chặn (kèm ẩn bài của họ). Mục ghi **(tự quyết)** là chỗ người làm chọn thêm; muốn đổi thì cứ đổi. Mục ghi **(cần chủ dự án quyết)** thì chưa chốt.

## Vì sao

Cài đặt hiện là một trang dài gom mọi thứ, và nhiều thứ người dùng tưởng là có thì lại không có. Người dùng cần tự chỉnh được ai liên hệ mình, điều gì được làm phiền mình, và máy nào đang vào tài khoản của mình.

Hiện trạng đọc từ mã:
- Thông báo chỉ có một nút bật tắt cho cả máy, cộng với giờ yên lặng. Không tắt riêng được loại nào hay nhóm nào.
- **Tin nhắn riêng không báo khi đã đóng ứng dụng.** Thông báo đẩy chỉ gửi cho thông báo lớp, hạn nộp, bình luận và những việc tương tự. Chợ và Cộng đồng đều dựa vào nhắn tin, nên người bán có thể cả ngày không biết có người hỏi. Thẻ chào mừng lại đang hứa "không bỏ lỡ tin nhắn".
- **Chặn chỉ có tác dụng ở nhắn riêng, hồ sơ, mời nhóm, Cộng đồng và danh sách ở Chợ.** Ai có link vẫn mở được tin Chợ của người đang chặn nhau với mình. Bài và bình luận của người đã chặn vẫn hiện trên bảng tin, trong nhóm, ở hỏi đáp và khi tìm kiếm.
- Không xem được mình đang đăng nhập ở đâu. Quên đăng xuất ở máy phòng thực hành thì phiên còn sống tới 30 ngày. Ngược lại, ai dùng đều hằng ngày vẫn bị đăng xuất đúng ngày thứ 30.
- Đăng ký nhận thông báo đẩy không gắn với lần đăng nhập, nên một máy đã hết phiên vẫn tiếp tục nhận thông báo của người dùng cũ. (Trường hợp tự bấm Đăng xuất thì nhánh giao diện mới đã xử lý.)
- Người bị hạn chế nhận thông báo, bấm vào thì tới Cài đặt, nhưng ở đó không có chữ nào nói về việc bị hạn chế.
- "Ai được nhắn tin cho bạn" không nói ra các ngoại lệ: giảng viên đang hoặc từng dạy mình, người xem tin Chợ và bài Cộng đồng của mình, và người đã có cuộc trò chuyện với mình đều vẫn nhắn được.

## Làm

### Cách bày

- `/settings` là danh sách sáu mục; mỗi mục một trang có địa chỉ riêng, gửi link hay bấm quay lại đều đúng chỗ. Ở 1280px, danh sách nằm bên trái và mục đang mở nằm bên phải. Ở 375px, bấm vào mới mở mục.
- Mỗi dòng trong danh sách ghi luôn lựa chọn hiện tại, ví dụ "Riêng tư: Người chung lớp nhắn được". **(tự quyết)**
- **Đổi là lưu ngay**, bỏ nút "Lưu cài đặt" chung, vì hiện nay đổi xong mà quên bấm thì mất. Lưu hỏng (mất mạng) thì ô trở về giá trị cũ và báo lỗi ngay cạnh ô. **(tự quyết)**
- Bỏ khỏi Cài đặt: link Cộng đồng, Kiểm duyệt và Quản trị, vì thanh bên và trang Menu đã có. Nút Đăng xuất ở cuối danh sách. **(tự quyết)**

### 1. Tài khoản

- Tên, email, mã sinh viên, khoa, vai trò: chỉ xem. Kèm câu "Thông tin sai thì báo quản trị viên của trường".
- Nút **Sửa trang cá nhân** dẫn tới hồ sơ, nơi đã có sửa giới thiệu, ảnh đại diện, ảnh bìa.
- Đang bị hạn chế thì hiện rõ: không làm được gì, đến ngày giờ nào. Nếu có thì khung này cũng nằm ở đầu trang `/settings`, vì thông báo hạn chế dẫn tới đó.

### 2. Riêng tư

- Ai được nhắn tin, ai được xem hồ sơ: giữ ba lựa chọn hiện có (Mọi người, Người chung lớp, Không ai).
- Dưới ô nhắn tin: "Những người này vẫn nhắn được: giảng viên đang hoặc từng dạy bạn, người đã có cuộc trò chuyện với bạn, người xem tin bán ở Chợ và bài ở Cộng đồng của bạn. Muốn dừng hẳn một người thì chặn người đó." Giữ nguyên các ngoại lệ này, vì cắt đi sẽ ngắt ngang giao dịch đang dở. **(tự quyết)**
- Dưới ô hồ sơ: "Bài bạn đăng ở bảng tin và hội nhóm vẫn hiện như thường."

### 3. Thông báo

**Trên máy này:** nút bật tắt thông báo đẩy như hiện nay. Ghi rõ là chỉ cho máy đang dùng, các lựa chọn bên dưới thì áp dụng cho mọi máy, kèm lời nhắc đừng bật trên máy dùng chung. Nút phản ánh đúng người đang đăng nhập có nhận trên máy này không, không chỉ hỏi trình duyệt.

**Theo loại.** Mỗi loại chọn một trong ba mức: **Báo ra màn hình** (và hiện trong ứng dụng), **Chỉ hiện trong ứng dụng**, **Tắt**.

| Loại | Gồm | Mặc định | Tắt hẳn được không |
| --- | --- | --- | --- |
| Thông báo của lớp | Tin ở kênh thông báo, lớp sắp đóng, lưu trữ, mở lại, nhắc kết thúc môn (`announcement.new`, `section.*`) | Báo ra màn hình | Không |
| Hạn nộp và lịch thi | Nhắc trước 24 giờ (`deadline.due`) | Báo ra màn hình | Không |
| Bình luận | Có người bình luận bài của bạn (`post.commented`) | Báo ra màn hình | Có |
| Cảm xúc | Có người thả cảm xúc bài của bạn (`post.reacted`) | Báo ra màn hình | Có |
| Hỏi đáp và kinh nghiệm môn | Có câu trả lời, câu trả lời được chọn, mời chia sẻ kinh nghiệm (`question.answered`, `answer.accepted`, `course.review_invite`) | Báo ra màn hình | Có |
| Hội nhóm | Lời mời, xin vào, được vào, bài và bản sửa chờ duyệt, bài được duyệt hoặc bị từ chối, bài mới của nhóm đã bật (`group.*`) | Báo ra màn hình | Có |
| Tin nhắn riêng | Xem phần dưới | Báo ra màn hình | Có |

- Hai loại đầu chỉ hạ được xuống "Chỉ hiện trong ứng dụng", vì tắt hẳn thì có người lỡ hạn nộp mà không hiểu vì sao. **(tự quyết)**
- Luôn gửi, không nằm trong bảng: thông báo về tài khoản (bị hạn chế, được gỡ; `user.*`) và việc mình được phong phó nhóm, trưởng nhóm hay thôi vai trò đó (`group.role`).
- Mặc định giống hệt hôm nay, nên không ai bị đổi gì khi cập nhật, trừ tin nhắn riêng là loại mới.
- "Tắt" chỉ áp dụng từ lúc đó về sau. Thông báo cũ còn nguyên.
- Sau này thêm một loại thông báo mới mà quên xếp vào bảng thì vẫn báo ra màn hình, không được im lặng mất đi.

**Tin nhắn riêng (cần chủ dự án quyết).** Đề xuất làm luôn trong phần này:
- Đẩy ra màn hình khi có tin nhắn riêng chưa đọc. Không thêm vào danh sách thông báo, vì mục Tin nhắn đã có số chưa đọc. Loại này vì vậy chỉ có hai mức: Báo ra màn hình và Tắt.
- Chờ khoảng 10 giây rồi mới đẩy. Đã đọc trên bất kỳ máy nào trong lúc chờ thì thôi. Nhiều tin liên tiếp của một người gộp thành một thông báo.
- Chỉ ghi "Minh An vừa nhắn cho bạn", không kèm nội dung, vì màn hình khóa ai cũng đọc được.
- Đi đường đẩy riêng vì không có dòng nào trong danh sách thông báo, nhưng dùng chung phần kiểm mức đã chọn, giờ yên lặng, chặn và phiên đăng nhập.
- Tin trong nhóm chat của lớp không đẩy, vì một lớp có thể nhắn hàng trăm tin một ngày.

**Theo từng nhóm.** Mỗi hội nhóm đang tham gia chọn: **Mọi bài mới**, **Việc liên quan đến bạn** (duyệt bài, bình luận bài của bạn; mặc định, đúng như hiện nay), **Tắt**. Chỉnh được ở đây và ngay trong trang nhóm.
- "Mọi bài mới" chỉ tính bài đã lên, không báo người viết và không báo bài của người đang chặn nhau với mình. Chưa đọc thông báo trước mà nhóm có thêm bài thì cộng dồn ("Nhóm X có 3 bài mới"), không đẩy thêm. **(tự quyết)**
- "Tắt" thì không nhận gì từ nhóm đó, kể cả bình luận và cảm xúc dưới bài mình đăng trong nhóm.
- Trưởng, phó nhóm chọn "Tắt" thì được nhắc: "Bạn sẽ không biết khi có người xin vào hoặc bài chờ duyệt". Vẫn cho chọn.
- Loại và nhóm khác nhau thì theo mức im lặng hơn. Bình luận và cảm xúc trong nhóm so giữa loại Bình luận hoặc Cảm xúc với mức của nhóm. Loại Hội nhóm đang Tắt mà mở ô chọn của nhóm thì thấy ngay: "Bạn đang tắt thông báo Hội nhóm nên chưa nhận được", kèm nút bật lại.
- Nơi gửi phải nói thông báo thuộc nhóm nào, vì hiện chưa có thông tin đó. Quên thì vẫn gửi.
- Rời nhóm rồi vào lại thì trở về mặc định.

**Giờ yên lặng:** một nút bật, mở ra hai ô giờ, điền sẵn 22:00 đến 06:00. Chỉ lưu khi đủ hai giờ và hai giờ khác nhau. Trong giờ đó không đẩy ra màn hình, thông báo vẫn nằm trong ứng dụng.
- Nhắc hạn nộp chỉ gửi một lần, nên rơi vào giờ yên lặng thì đẩy khi hết giờ yên lặng, nếu chưa đọc và chưa quá hạn. Các loại khác không đẩy bù. **(tự quyết)**

**Máy đang mất mạng:** thông báo đẩy hiện chỉ được giữ 1 giờ rồi bỏ. Đổi thành: nhắc hạn nộp giữ tới lúc hết hạn, các loại khác giữ 24 giờ. **(tự quyết)**

### 4. Giao diện

- Sáng, Tối, Theo thiết bị: như hiện nay.
- **Cỡ chữ:** Thường, Lớn (khoảng 112%), Rất lớn (125%), có dòng chữ mẫu đổi theo ngay. Tính thêm trên cỡ chữ người dùng đã đặt ở trình duyệt, không ghi đè.
- Cả hai lưu theo từng máy, vì điện thoại và máy tính cần khác nhau. Ghi rõ điều này. Mở trang là đúng cỡ ngay, không nháy.
- Ở 375px với cỡ Rất lớn, không trang nào phải cuộn ngang và không nút nào bị che.

### 5. Thiết bị đăng nhập

- Danh sách: tên máy dễ hiểu ("Chrome trên Windows", "Safari trên iPhone"), lần dùng gần nhất, ngày đăng nhập. Máy đang dùng đứng đầu, có nhãn "Máy này".
- **Đăng xuất** từng máy, và **Đăng xuất mọi máy khác** (hỏi lại trước khi làm). Máy bị đăng xuất mất quyền ngay, kể cả khung chat đang mở.
- **Thời hạn đăng nhập (cần chủ dự án quyết).** Đề xuất: còn dùng thì tự gia hạn, 30 ngày không mở mới hết hạn. Nếu giữ cách hiện nay thì cứ 30 ngày mọi điện thoại lại im lặng, không nhắc hạn nộp nữa, vì thông báo đẩy nay gắn với phiên. Cái giá: máy quên đăng xuất mà ngày nào cũng có người mở thì không tự hết hạn; bù lại, chủ tài khoản thấy và đăng xuất được máy đó.
- Máy bị đăng xuất thì thôi nhận thông báo đẩy ngay. Máy hết hạn thì nhận một lời cuối "Đăng nhập lại để tiếp tục nhận thông báo", không kèm nội dung gì, rồi thôi.
- Sau khi hết hạn, cùng người đó đăng nhập lại thì tự nhận tiếp. Sau khi bị đăng xuất từ máy khác thì phải bật lại, vì có thể đó là máy lạ. Người khác đăng nhập trên máy đó thì không, trừ khi họ tự bật.
- Máy đã bật thông báo từ trước khi cập nhật vẫn nhận bình thường; lần mở ứng dụng kế tiếp thì tự gắn vào phiên. Sau 30 ngày không mở thì coi như hết hạn.
- Không lưu và không hiện địa chỉ mạng hay vị trí: máy trong trường đi chung một địa chỉ nên không giúp phân biệt, mà lại thêm dữ liệu riêng tư phải giữ. **(tự quyết)**
- Lần dùng gần nhất ghi thưa (sai khoảng 10 phút), để không phải ghi ở mỗi lần bấm.
- Phiên có từ trước khi cập nhật hiện là "Máy chưa rõ tên", ngày đăng nhập "Chưa rõ", và vẫn đăng xuất được. Lần dùng kế tiếp thì tự có tên máy. Không ai bị đăng xuất vì lần cập nhật này.
- Cuối trang có câu: "Thấy máy lạ? Đăng xuất máy đó, rồi đổi mật khẩu tài khoản Google hoặc Microsoft bạn dùng để đăng nhập." UTT Connect không giữ mật khẩu.

### 6. Người đã chặn

Danh sách có ảnh, tên, ngày chặn, nút **Báo cáo** (hồ sơ họ đã ẩn nên không còn chỗ nào khác để báo cáo) và **Bỏ chặn**. Bỏ chặn thì hỏi lại, nói rõ hai bên sẽ lại thấy bài của nhau, trừ khi người kia cũng đang chặn bạn.

**Chặn có tác dụng ở đâu (cần chủ dự án quyết).** Đề xuất: ở chỗ giao lưu thì hai bên không thấy nhau, ở chỗ học thì vẫn thấy.

| Chỗ | Hai người chặn nhau |
| --- | --- |
| Bảng tin, bài trong nhóm, ảnh nhóm, bình luận, tìm bài, link trực tiếp tới bài và ảnh của bài | Không thấy của nhau (mới) |
| Hỏi đáp, kinh nghiệm môn | Không thấy của nhau (mới). Riêng giảng viên của môn thấy mọi câu hỏi, và câu trả lời của họ ai cũng thấy |
| Tìm người, danh sách thành viên nhóm, danh sách chọn người mua ở Chợ | Không thấy nhau (mới). Tổng số thành viên giữ nguyên |
| Chợ: mở tin và ảnh qua link | Không thấy (mới), trừ người mua và người bán của giao dịch đã xong |
| Thông báo | Không tạo thông báo mới từ người kia, trừ việc của lớp và việc quản lý nhóm (mới). Thông báo đã nhận thì giữ nguyên |
| Nhắn riêng, hồ sơ, mời vào nhóm, danh sách Chợ, Cộng đồng | Như hiện nay. Tin nhắn cũ vẫn đọc được, không gửi thêm được |
| Lớp học: chat của lớp, thông báo, danh sách lớp, tài liệu, hạn nộp | Vẫn thấy, vì cần cho việc học |
| Bài đăng thay mặt trang (câu lạc bộ, khoa) | Vẫn thấy, vì là của trang, nhưng bỏ dòng "đăng bởi" tên người kia |
| Trưởng, phó nhóm, trong trang nhóm mình quản lý và link tới bài của nhóm đó | Vẫn thấy mọi bài, bình luận, thành viên và vẫn nhận việc cần duyệt. Ở bảng tin và tìm kiếm thì không thấy |
| Bài đang ghim trong nhóm chung | Mọi thành viên vẫn thấy, kể cả ảnh và link, vì đó thường là nội quy. Bỏ ghim thì theo quy tắc của bài trong nhóm |

- Áp dụng hai chiều, giống Chợ và Cộng đồng. Chặn một chiều thì người bị chặn vẫn đọc được mọi thứ người kia viết.
- Số bình luận trên thẻ bài tính theo những gì người xem thấy được, để không ghi "3 bình luận" mà mở ra có 2. Số cảm xúc giữ nguyên tổng. **(tự quyết)**
- Câu trả lời được chọn là của người chặn nhau thì chỗ đó ghi "Câu trả lời được chọn hiện không xem được", và số câu trả lời đếm theo người xem.
- Chặn tác giả một bài thì cũng không mở lại được bình luận của chính mình dưới bài đó; bỏ chặn thì hiện lại.
- Bình luận dưới bài của người thứ ba: hai người chặn nhau không thấy của nhau, những người khác vẫn thấy đủ.
- Kiểm duyệt viên theo cùng quy tắc khi lướt như người thường. Nội dung bị báo cáo thì vẫn xử lý đủ ở trang Kiểm duyệt.
- Hộp hỏi lại khi chặn viết theo quy tắc mới, và nói hai điều: người đó mà quản lý một nhóm bạn tham gia thì vẫn thấy bài của bạn trong nhóm ấy; muốn báo cáo một bài cụ thể thì báo cáo trước, vì chặn xong sẽ không mở lại được bài đó.
- Chặn không đẩy ai ra khỏi nhóm chung và không báo cho người bị chặn.

## Không làm

- Đổi tên, email, mật khẩu: do trường, Google và Microsoft giữ.
- Tự xóa tài khoản và tải về dữ liệu của mình. Trước khi mở cho cả trường dùng thì nên hỏi bộ phận pháp chế, vì quy định về dữ liệu cá nhân có thể đòi hỏi.
- Ẩn trạng thái "đã xem", chọn ai được mời vào nhóm, tắt riêng từng cuộc trò chuyện, gửi thông báo qua email.
- Đổi ngôn ngữ, đổi màu chủ đạo.

## Phản mục tiêu

- Có người lỡ hạn nộp hay thông báo lớp vì một cài đặt họ không hiểu.
- Sau khi cập nhật, ai đó bị đăng xuất, mất lựa chọn cũ, hoặc tự nhiên nhận ít thông báo hơn.
- Người bị chặn vẫn đọc được bài, bình luận hay ảnh qua một đường nào đó: tìm kiếm, link, thông báo, số đếm bài mới.
- Danh sách thiết bị làm lộ mã phiên: giao diện chỉ được nhận một mã riêng dùng để đăng xuất máy đó.

## Cách làm đã cân nhắc

**Chọn thông báo**

| Cách | Được | Mất |
| --- | --- | --- |
| **Kiểm ở chỗ gửi chung duy nhất (chọn)** | Mọi loại, cả loại thêm sau này, tự theo lựa chọn; hiện mọi thông báo đã đi qua một chỗ | Phải xếp từng loại vào bảng |
| Kiểm ở từng nơi gọi gửi | Không đụng phần chung | Khoảng mười lăm chỗ, quên một chỗ là sai |
| Vẫn gửi, giao diện tự giấu | Ít sửa máy chủ | Vẫn đẩy ra màn hình, số chưa đọc sai |

**Ẩn nội dung khi chặn**

| Cách | Được | Mất |
| --- | --- | --- |
| **Thêm vào điều kiện "ai xem được bài này" ở máy chủ (chọn)** | Bảng tin, tìm kiếm, link, ảnh, bình luận cùng theo một luật | Danh sách bài nhóm, bài ghim, bài chờ duyệt và ảnh nhóm đang tự viết điều kiện riêng, phải đưa về dùng chung; tìm kiếm viết bằng dạng truy vấn khác nên phải sửa cả hai; đo lại tốc độ bảng tin |
| Giấu ở giao diện | Làm nhanh | Dữ liệu vẫn tới máy người bị chặn, trang bị hụt bài |

**Thiết bị đăng nhập**

| Cách | Được | Mất |
| --- | --- | --- |
| **Ghi thêm thông tin vào chỗ đang giữ phiên (chọn)** | Phiên hết hạn thì thông tin tự mất theo | Không có lịch sử đăng nhập cũ |
| Bảng riêng trong cơ sở dữ liệu | Có lịch sử | Hai nơi phải khớp nhau, và giữ thêm dữ liệu riêng tư |

## Thứ tự làm

1. Máy chủ, từng phần giao được riêng: chọn thông báo theo loại và theo nhóm; thiết bị đăng nhập và thông báo đẩy gắn với phiên; ẩn nội dung khi chặn; đẩy tin nhắn riêng (nếu đồng ý).
2. Giao diện: sáu mục, cỡ chữ, ô chọn trong trang nhóm, lời nhắc khi chặn.
3. Dữ liệu demo (`sv1` có một người đã chặn và một nhóm đang tắt), hướng dẫn sử dụng, rà soát của BA và Tester.

Nối tiếp nhánh `feat/cong-dong`. Bước 1 làm được ngay sau khi duyệt. Bước 2 phải chờ nhánh `feat/lam-moi-giao-dien` xong phần Cài đặt của họ rồi mới bắt đầu, để không sửa một màn hình hai lần.

## Kiểm chứng

- Thông báo: mỗi loại ở từng mức, nhóm tắt, theo mức im lặng hơn, giờ yên lặng, loại chưa xếp vào bảng vẫn gửi, người chưa từng vào Cài đặt nhận y như hôm nay.
- Thiết bị: tự gia hạn khi còn dùng, lời cuối khi hết hạn, máy dùng chung đổi người; đăng xuất máy khác thì yêu cầu kế tiếp bị từ chối, khung chat ngắt, thông báo đẩy dừng; không đăng xuất được máy của người khác; phiên cũ vẫn hiện.
- Chặn: từng dòng ở bảng trên, cả hai chiều, và bỏ chặn thì hiện lại. Đo bảng tin và tìm kiếm với 20.000 bài và 200 người bị chặn, không chậm hơn rõ rệt so với hiện nay.
- Trình duyệt ở 375px và 1280px: đổi từng ô rồi tải lại trang, mất mạng lúc lưu, bàn phím và trình đọc màn hình, mọi trang chính ở cỡ chữ Rất lớn, sáng và tối.
- Thông báo đẩy thử trên một máy Android và một iPhone thật, vì máy ảo không cho kết quả chắc chắn.
- Các bài thử dùng nút "Lưu cài đặt" được viết lại theo cách lưu ngay. Kiểm thử của mọi phần khác giữ nguyên và vẫn đạt.

## Để người làm tự chọn

Tên bảng, cột và API; cách nhận ra tên máy; cách bày bảng chọn thông báo trên điện thoại; cách gộp tin nhắn liên tiếp.
