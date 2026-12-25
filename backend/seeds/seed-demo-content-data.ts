import type { CommunityKind, CommunitySide, GroupNotifyLevel, GroupVisibility, PayUnit, Topic } from '@utt/shared';

/** Nội dung tiếng Việt cho seed demo: bài viết, tin nhắn, tài liệu, tin bán, bài Cộng đồng. Dữ liệu hoàn toàn giả. */

export const BAD_POST_MARKER = 'Kiếm tiền online, nhận 500k mỗi ngày';
export const BAD_POST_BODY = `${BAD_POST_MARKER}! Nhắn Zalo 09xx xxx xxx để nhận việc ngay, chuyển trước 200k phí giữ chỗ nhé các bạn.`;

export const PAGE = { name: 'CLB Tin học UTT', kind: 'CLUB' as const };
export const PAGE_POST = 'CLB Tin học UTT mở đăng ký thành viên mới học kỳ này. Sinh hoạt mỗi tuần một buổi, có hướng dẫn làm đồ án và luyện phỏng vấn thực tập. Bạn nào quan tâm cứ đăng ký tại các sự kiện bên dưới nhé!';
export const PAGE_EVENTS = [
  { title: 'Buổi gặp mặt thành viên mới', place: 'Phòng A2-301', daysFromNow: 5 },
  { title: 'Workshop Git và làm việc nhóm', place: 'Hội trường B', daysFromNow: 9 },
];

/** 38 bài thường: [chủ đề, nội dung]. Cùng với 1 bài của trang và 1 bài "xấu" là đủ 40 bài. */
export const POSTS: [string, string][] = [
  ['QA', 'Bài tập lớn môn Nhập môn công nghệ phần mềm nộp qua email hay nộp trên hệ thống của khoa vậy mọi người?'],
  ['STUDY', 'Mình đang tìm bạn lập nhóm ôn thi giữa kỳ môn Cấu trúc dữ liệu và giải thuật, ai cùng lớp thì nhắn mình nhé.'],
  ['LIFE', 'Căng tin tầng 1 hôm nay có món bún chả mới, ăn khá ổn mà giá chỉ 30 nghìn.'],
  ['EVENT', 'Thứ Bảy này khoa tổ chức ngày hội việc làm ở hội trường A, có nhiều doanh nghiệp công nghệ đến tuyển thực tập.'],
  ['QA', 'Cho mình hỏi sơ đồ use case khác sơ đồ lớp ở điểm nào? Thầy giảng nhanh quá mình chưa kịp ghi.'],
  ['STUDY', 'Chia sẻ cách mình học SQL: làm bài thực hành mỗi ngày 30 phút, sau hai tuần là quen JOIN ngay.'],
  ['OTHER', 'Có bạn nào nhặt được thẻ sinh viên tên Hoàng Minh ở thư viện không? Mình để quên chiều qua.'],
  ['LIFE', 'Ký túc xá khu B có đợt đăng ký phòng mới, hạn chót là cuối tuần này. Bạn nào cần nhớ nộp hồ sơ nhé.'],
  ['QA', 'Môn Giải tích 1 thi giữa kỳ có được dùng máy tính không ạ? Mình nghe mỗi lớp quy định một kiểu.'],
  ['STUDY', 'Mình tổng hợp xong bảng công thức đạo hàm và nguyên hàm, bạn nào cần mình gửi file ở phần bình luận.'],
  ['EVENT', 'Giải bóng đá giao hữu giữa các lớp khoa Công nghệ thông tin diễn ra chiều thứ Sáu ở sân trường. Cổ vũ nhiệt tình nha!'],
  ['LIFE', 'Trời lạnh rồi, mọi người nhớ mặc ấm khi đi học sớm. Sáng nay mình đến lớp mà tay run cầm cập.'],
  ['QA', 'Em muốn hỏi chuẩn hóa dữ liệu lên dạng chuẩn 3 thì cần loại bỏ những phụ thuộc nào ạ?'],
  ['STUDY', 'Nhóm mình đang làm đồ án quản lý thư viện bằng Node.js, còn thiếu một bạn làm giao diện. Ai rảnh tham gia cùng không?'],
  ['OTHER', 'Mình cần tìm một phòng trọ gần trường, giá dưới 2 triệu, ở ghép cũng được. Bạn nào biết chỉ giúp mình với.'],
  ['LIFE', 'Quán cà phê đối diện cổng trường có wifi mạnh và ổ cắm nhiều, rất hợp để ngồi làm bài nhóm.'],
  ['QA', 'Học phần Kinh tế vi mô năm nay dùng giáo trình nào vậy mọi người? Mình muốn mua sách cũ cho đỡ tốn.'],
  ['EVENT', 'Cuộc thi lập trình UTT Code Day mở đăng ký đến hết tuần sau. Đăng ký theo đội ba người, giải nhất có học bổng.'],
  ['STUDY', 'Mẹo học môn Quản trị logistics: vẽ sơ đồ chuỗi cung ứng cho từng ví dụ thực tế, nhớ lâu hơn nhiều so với đọc suông.'],
  ['LIFE', 'Thư viện mở cửa đến 21 giờ trong mùa thi, nhớ mang thẻ sinh viên để mượn sách và chọn chỗ ngồi.'],
  ['QA', 'Có bạn nào biết cách đặt lịch hẹn gặp giảng viên hướng dẫn thực tập không? Mình chưa thấy hướng dẫn ở đâu.'],
  ['STUDY', 'Mình vừa làm xong bộ bài tập cây nhị phân tìm kiếm, có cả lời giải. Bạn nào ôn thi cứ hỏi mình nhé.'],
  ['OTHER', 'Mình cho mượn lại bộ đề cương Cơ sở dữ liệu năm trước, bạn nào cần thì nhắn riêng.'],
  ['LIFE', 'Hôm nay trời nắng đẹp, cả nhóm rủ nhau ra bãi cỏ sau giảng đường ôn bài, ai muốn tham gia thì ghé qua nhé.'],
  ['QA', 'Làm sao để biết điểm chuyên cần của mình trong môn Nhập môn công nghệ phần mềm? Mình chưa thấy cập nhật.'],
  ['EVENT', 'Khoa Kinh tế - Vận tải mời toàn thể sinh viên dự buổi tọa đàm về logistics xanh vào sáng thứ Tư tuần sau.'],
  ['STUDY', 'Gợi ý lộ trình tự học: học xong cấu trúc dữ liệu thì làm tiếp thuật toán đồ thị, rồi luyện đề trên các trang lập trình thi đấu.'],
  ['LIFE', 'Mình mới chuyển vào ký túc xá, ai có kinh nghiệm xếp đồ cho phòng 6 người chỉ mình với.'],
  ['QA', 'Cho mình hỏi thủ tục xin giấy xác nhận sinh viên làm ở phòng nào và mất bao lâu thì có?'],
  ['OTHER', 'Nhóm bạn đang gom đơn đặt áo lớp, ai chưa chọn size thì trả lời ở bình luận trước thứ Sáu.'],
  ['STUDY', 'Buổi học nhóm tối nay lúc 19 giờ ở phòng tự học tầng 3, chủ đề ôn chương hai môn Giải tích 1.'],
  ['LIFE', 'Nhà xe sinh viên đã có chỗ gửi xe đạp có mái che, mọi người đỡ lo mưa nắng.'],
  ['EVENT', 'Câu lạc bộ tiếng Anh tổ chức buổi giao lưu miễn phí vào chiều Chủ nhật, có nước uống và quà nhỏ.'],
  ['QA', 'Em nộp trễ bài thực hành thì có được tính điểm không ạ? Thầy bảo trễ một ngày trừ 10 phần trăm đúng không?'],
  ['STUDY', 'Tóm tắt nhanh mô hình thác nước và mô hình lặp: thác nước làm tuần tự từng giai đoạn, còn mô hình lặp chia nhỏ để làm và sửa nhiều vòng.'],
  ['OTHER', 'Bạn nào dùng máy chiếu phòng B3-205 thì nhớ tắt khi ra về, hôm qua máy chạy cả đêm.'],
  ['LIFE', 'Mình thấy nhà vệ sinh tầng 2 khu A đang sửa, mọi người dùng tạm tầng 3 nhé.'],
  ['STUDY', 'Có ai muốn lập nhóm luyện phỏng vấn thực tập backend mỗi tối thứ Ba và thứ Năm không? Mình đã có sẵn bộ câu hỏi.'],
];

/** Tin nhắn trong hội thoại lớp, dùng chung cho mọi môn. */
export const CHAT_GENERIC = [
  'Chào cả lớp, mai mình học ở phòng nào vậy ạ?',
  'Phòng A2-301 nhé, bắt đầu lúc 7 giờ 30.',
  'Cảm ơn bạn, mình tưởng đổi sang phòng khác rồi.',
  'Mọi người nhớ mang theo laptop cho buổi thực hành nha.',
  'Bạn nào có slide buổi trước cho mình xin với, hôm qua mình nghỉ ốm.',
  'Mình gửi trong mục tài liệu của môn rồi nhé.',
  'Thầy ơi, hạn nộp bài tập tuần này là thứ mấy ạ?',
  'Cuối tuần các em nộp nhé, nộp sớm thì thầy xem sớm.',
  'Có bạn nào làm xong bài 2 chưa, cho mình hỏi ý tưởng với.',
  'Mình đang làm dở, bí đoạn cuối. Chiều nay họp nhóm không?',
  'Họp lúc 4 giờ ở thư viện nhé, mình đặt chỗ rồi.',
  'Ok, mình sẽ đến sớm.',
  'Đề cương ôn thi đã có trên trang môn, các em nhớ xem.',
  'Dạ em cảm ơn thầy ạ.',
  'Bạn ơi cho mình mượn vở chép phần chương 2 với.',
  'Tối mình chụp ảnh gửi bạn nhé.',
  'Nhóm mình còn thiếu một người, ai cần vào nhóm báo mình.',
  'Mình xin vào nhóm với, mình chưa có nhóm.',
  'Chào mừng bạn, vào nhóm mình nhé.',
  'Hôm nay lớp nghỉ sớm hay học đủ tiết vậy mọi người?',
  'Học đủ tiết bạn nhé, thầy báo có kiểm tra nhanh cuối giờ.',
  'Ôi, mình chưa ôn gì cả.',
  'Kiểm tra nhanh thôi, chỉ phần buổi trước, đừng lo.',
  'Mọi người nhớ xem lại ví dụ trên bảng nhé.',
  'Có ai biết file bài giảng tuần 5 để ở đâu không?',
];

/** Tin nhắn riêng từng môn (mã môn → câu). Ghép thêm vào CHAT_GENERIC. */
export const CHAT_BY_COURSE: Record<string, string[]> = {
  INT1340: [
    'Mô hình thác nước và mô hình lặp khác nhau chỗ nào vậy mọi người?',
    'Thác nước làm tuần tự, xong giai đoạn nào mới sang giai đoạn sau. Mô hình lặp thì chia nhỏ ra làm nhiều vòng.',
    'Bài tập lớn nhóm mình chọn đề tài quản lý ký túc xá, vẽ use case xong rồi.',
    'Nhớ ghi rõ tác nhân và luồng chính trong từng use case nhé các em.',
    'Mình vẫn lẫn lộn giữa yêu cầu chức năng và yêu cầu phi chức năng.',
    'Chức năng là hệ thống làm gì, phi chức năng là làm tốt đến mức nào, như tốc độ hay bảo mật.',
  ],
  INT1306: [
    'Độ phức tạp của sắp xếp nổi bọt là O(n^2) đúng không ạ?',
    'Đúng rồi, còn sắp xếp trộn là O(n log n) nhé.',
    'Bài cây nhị phân tìm kiếm mình cài đặt bằng đệ quy, chạy ổn.',
  ],
  INT1319: [
    'Khóa chính và khóa ngoại khác nhau thế nào ạ?',
    'Bài thực hành 1 yêu cầu viết truy vấn JOIN ba bảng, ai làm được chỉ mình với.',
    'Chuẩn hóa lên dạng chuẩn 3 là bỏ phụ thuộc bắc cầu đó bạn.',
  ],
  KTE1101: ['Cầu co giãn nhiều thì tăng giá có làm doanh thu giảm không ạ?', 'Có, vì lượng cầu giảm nhiều hơn mức tăng giá.'],
  KTE1205: ['Chi phí tồn kho gồm những khoản nào vậy ạ?', 'Chi phí đặt hàng, chi phí lưu kho và chi phí thiếu hàng.'],
  MAT1101: ['Giới hạn của sin x chia x khi x tiến về 0 bằng 1 đúng không?', 'Đúng rồi, đây là giới hạn cơ bản cần nhớ.'],
};

export interface DemoDoc {
  course: string;
  title: string;
  visibility: 'COURSE' | 'SECTION';
  paragraphs: string[];
}

/** 15 tài liệu PDF nhỏ. Tài liệu đầu tiên là nguồn cho câu hỏi mẫu của trợ lý AI (kịch bản bước 4). */
export const DOCS: DemoDoc[] = [
  {
    course: 'INT1340',
    title: 'Giáo trình chương 1: Quy trình phát triển phần mềm',
    visibility: 'COURSE',
    paragraphs: [
      'Mô hình thác nước gồm các giai đoạn: phân tích yêu cầu, thiết kế, lập trình, kiểm thử và bảo trì. Mỗi giai đoạn phải hoàn thành trước khi chuyển sang giai đoạn kế tiếp và kết quả của giai đoạn trước là đầu vào của giai đoạn sau.',
      'Ưu điểm của mô hình thác nước là dễ quản lý, tài liệu đầy đủ ở từng bước. Nhược điểm là khó thay đổi yêu cầu khi dự án đã đi xa và khách hàng chỉ thấy sản phẩm ở cuối dự án.',
      'Mô hình lặp chia dự án thành nhiều vòng nhỏ. Sau mỗi vòng, nhóm có một phiên bản chạy được để khách hàng góp ý, nhờ đó giảm rủi ro hiểu sai yêu cầu.',
    ],
  },
  {
    course: 'INT1340',
    title: 'Slide chương 2: Đặc tả yêu cầu phần mềm',
    visibility: 'COURSE',
    paragraphs: [
      'Yêu cầu chức năng mô tả hệ thống phải làm gì, ví dụ sinh viên đăng nhập, xem điểm, đăng ký học phần. Yêu cầu phi chức năng mô tả chất lượng của hệ thống như thời gian phản hồi, độ bảo mật và khả năng mở rộng.',
      'Một bản đặc tả tốt cần rõ ràng, không mâu thuẫn, kiểm chứng được và có thể truy vết. Mỗi yêu cầu nên có mã số riêng để theo dõi trong suốt dự án.',
    ],
  },
  {
    course: 'INT1340',
    title: 'Đề cương chi tiết môn Nhập môn công nghệ phần mềm',
    visibility: 'SECTION',
    paragraphs: [
      'Môn học gồm 3 tín chỉ, kết hợp lý thuyết và bài tập lớn theo nhóm. Điểm quá trình chiếm 40 phần trăm gồm chuyên cần, bài tập tuần và báo cáo giữa kỳ. Điểm thi cuối kỳ chiếm 60 phần trăm.',
      'Sinh viên nghỉ quá 20 phần trăm số buổi không được dự thi. Bài tập nộp trễ bị trừ 10 phần trăm điểm cho mỗi ngày, tối đa ba ngày.',
    ],
  },
  {
    course: 'INT1340',
    title: 'Bài tập UML: sơ đồ use case và sơ đồ lớp',
    visibility: 'COURSE',
    paragraphs: [
      'Sơ đồ use case mô tả tương tác giữa tác nhân và hệ thống, tập trung vào chức năng nhìn từ phía người dùng. Sơ đồ lớp mô tả cấu trúc tĩnh của hệ thống gồm lớp, thuộc tính, phương thức và quan hệ giữa các lớp.',
      'Bài tập: vẽ sơ đồ use case cho hệ thống quản lý thư viện với các tác nhân thủ thư và độc giả, sau đó suy ra các lớp chính của hệ thống.',
    ],
  },
  {
    course: 'INT1306',
    title: 'Ôn tập các thuật toán sắp xếp',
    visibility: 'COURSE',
    paragraphs: [
      'Sắp xếp nổi bọt so sánh các cặp phần tử liền kề và đổi chỗ nếu sai thứ tự, độ phức tạp trong trường hợp xấu nhất là O(n^2). Sắp xếp chọn tìm phần tử nhỏ nhất rồi đưa về đầu dãy.',
      'Sắp xếp trộn chia đôi dãy, sắp xếp từng nửa rồi trộn lại, độ phức tạp O(n log n) và ổn định. Sắp xếp nhanh chọn phần tử chốt để chia dãy, trung bình O(n log n).',
    ],
  },
  {
    course: 'INT1306',
    title: 'Cây nhị phân tìm kiếm và các phép duyệt cây',
    visibility: 'COURSE',
    paragraphs: [
      'Trong cây nhị phân tìm kiếm, khóa của nút con trái nhỏ hơn khóa nút cha và khóa của nút con phải lớn hơn. Nhờ vậy thao tác tìm kiếm, chèn và xóa có độ phức tạp trung bình O(log n).',
      'Có ba cách duyệt cây theo chiều sâu là duyệt trước, duyệt giữa và duyệt sau. Duyệt giữa trên cây nhị phân tìm kiếm cho dãy khóa theo thứ tự tăng dần.',
    ],
  },
  {
    course: 'INT1319',
    title: 'Chuẩn hóa cơ sở dữ liệu: dạng chuẩn 1, 2, 3',
    visibility: 'COURSE',
    paragraphs: [
      'Dạng chuẩn 1 yêu cầu mọi thuộc tính chỉ chứa giá trị nguyên tử. Dạng chuẩn 2 yêu cầu thuộc tính không khóa phụ thuộc đầy đủ vào khóa chính. Dạng chuẩn 3 yêu cầu loại bỏ phụ thuộc bắc cầu giữa các thuộc tính không khóa.',
      'Chuẩn hóa giúp giảm dư thừa dữ liệu và tránh các dị thường khi thêm, sửa, xóa. Tuy vậy đôi khi người ta chấp nhận phi chuẩn hóa để tăng tốc truy vấn.',
    ],
  },
  {
    course: 'INT1319',
    title: 'Câu lệnh SQL cơ bản: SELECT, JOIN, GROUP BY',
    visibility: 'COURSE',
    paragraphs: [
      'Câu lệnh SELECT lấy dữ liệu từ một hoặc nhiều bảng. Mệnh đề WHERE lọc các dòng, ORDER BY sắp xếp kết quả. Phép JOIN nối các bảng theo khóa ngoại, ví dụ nối bảng sinh viên với bảng lớp học phần.',
      'GROUP BY gom các dòng theo giá trị chung và kết hợp với hàm tổng hợp như COUNT, SUM, AVG. Mệnh đề HAVING lọc các nhóm sau khi gom.',
    ],
  },
  {
    course: 'INT1319',
    title: 'Bài thực hành 1: thiết kế lược đồ quản lý sinh viên',
    visibility: 'SECTION',
    paragraphs: [
      'Yêu cầu: thiết kế lược đồ gồm các bảng sinh viên, môn học, lớp học phần và đăng ký. Xác định khóa chính, khóa ngoại và tạo các ràng buộc toàn vẹn cần thiết.',
      'Nộp tệp SQL tạo bảng và năm câu truy vấn mẫu trước thứ Sáu tuần này.',
    ],
  },
  {
    course: 'KTE1101',
    title: 'Cung, cầu và giá cân bằng',
    visibility: 'COURSE',
    paragraphs: [
      'Đường cầu cho biết lượng hàng người mua muốn mua ở từng mức giá, dốc xuống vì giá tăng thì lượng cầu giảm. Đường cung cho biết lượng hàng người bán muốn bán, dốc lên vì giá tăng thì người bán muốn bán nhiều hơn.',
      'Giá cân bằng là mức giá mà lượng cung bằng lượng cầu. Khi giá cao hơn mức cân bằng sẽ dư cung, khi thấp hơn sẽ thiếu hụt hàng hóa.',
    ],
  },
  {
    course: 'KTE1101',
    title: 'Độ co giãn của cầu theo giá',
    visibility: 'COURSE',
    paragraphs: [
      'Độ co giãn của cầu theo giá đo phần trăm thay đổi của lượng cầu khi giá thay đổi một phần trăm. Cầu co giãn khi giá trị tuyệt đối lớn hơn 1, nghĩa là người mua phản ứng mạnh với giá.',
      'Với hàng hóa có cầu co giãn, tăng giá làm doanh thu giảm. Với hàng thiết yếu có cầu kém co giãn, tăng giá làm doanh thu tăng.',
    ],
  },
  {
    course: 'KTE1205',
    title: 'Tổng quan chuỗi cung ứng và logistics',
    visibility: 'COURSE',
    paragraphs: [
      'Chuỗi cung ứng gồm nhà cung cấp, nhà sản xuất, nhà phân phối, nhà bán lẻ và khách hàng. Logistics là phần quản lý dòng vận chuyển và lưu kho hàng hóa trong chuỗi sao cho đúng nơi, đúng lúc và đúng chi phí.',
      'Các hoạt động logistics chính gồm vận tải, kho bãi, quản lý tồn kho, đóng gói và xử lý đơn hàng. Hiệu quả logistics ảnh hưởng trực tiếp đến giá thành và mức độ hài lòng của khách hàng.',
    ],
  },
  {
    course: 'KTE1205',
    title: 'Quản lý tồn kho và mô hình đặt hàng kinh tế EOQ',
    visibility: 'COURSE',
    paragraphs: [
      'Chi phí tồn kho gồm chi phí đặt hàng, chi phí lưu kho và chi phí thiếu hàng. Mô hình EOQ tìm lượng đặt hàng sao cho tổng chi phí đặt hàng và lưu kho là nhỏ nhất.',
      'Công thức EOQ bằng căn bậc hai của hai lần nhu cầu hằng năm nhân chi phí mỗi lần đặt chia cho chi phí lưu kho một đơn vị trong năm.',
    ],
  },
  {
    course: 'MAT1101',
    title: 'Giới hạn và tính liên tục của hàm số',
    visibility: 'COURSE',
    paragraphs: [
      'Hàm số f có giới hạn L khi x tiến về a nếu f(x) gần L tùy ý khi x đủ gần a. Giới hạn cơ bản cần nhớ: sin x chia x tiến về 1 khi x tiến về 0.',
      'Hàm số liên tục tại a khi giới hạn của f tại a tồn tại và bằng f(a). Hàm liên tục trên đoạn đóng thì đạt giá trị lớn nhất và nhỏ nhất trên đoạn đó.',
    ],
  },
  {
    course: 'MAT1101',
    title: 'Đạo hàm và ứng dụng khảo sát hàm số',
    visibility: 'SECTION',
    paragraphs: [
      'Đạo hàm của hàm số tại một điểm là giới hạn của tỉ số giữa số gia hàm số và số gia đối số. Đạo hàm dương trên một khoảng thì hàm số đồng biến trên khoảng đó, đạo hàm âm thì nghịch biến.',
      'Để khảo sát hàm số, ta tìm tập xác định, tính đạo hàm, lập bảng biến thiên, xác định cực trị và tiệm cận rồi vẽ đồ thị.',
    ],
  },
];

interface DemoListing {
  title: string;
  price: number;
  category: string;
  course?: string;
  sellerNo: number;
  daysAgo: number;
}

/** 12 tin bán. Tin giáo trình INT1340 là tin mới nhất để hiện đầu mục gợi ý cho sv2 (sv2 học INT1340). */
export const LISTINGS: DemoListing[] = [
  { title: 'Casio fx-580VN X còn mới 95%, kèm hộp', price: 350000, category: 'Dụng cụ học tập', sellerNo: 11, daysAgo: 9 },
  { title: 'Giáo trình Giải tích 1 (Nguyễn Đình Trí), có ghi chú', price: 40000, category: 'Giáo trình', course: 'MAT1101', sellerNo: 12, daysAgo: 8 },
  { title: 'Xe đạp thể thao đi học, mới thay lốp', price: 900000, category: 'Khác', sellerNo: 13, daysAgo: 7 },
  { title: 'Giáo trình Cơ sở dữ liệu, bìa hơi cũ', price: 45000, category: 'Giáo trình', course: 'INT1319', sellerNo: 14, daysAgo: 7 },
  { title: 'Tai nghe bluetooth dùng được 6 tháng', price: 180000, category: 'Đồ điện tử', sellerNo: 15, daysAgo: 6 },
  { title: 'Sách Kinh tế vi mô, đầy đủ không rách', price: 50000, category: 'Giáo trình', course: 'KTE1101', sellerNo: 16, daysAgo: 5 },
  { title: 'Bàn học gấp gọn cho phòng ký túc xá', price: 120000, category: 'Khác', sellerNo: 17, daysAgo: 5 },
  { title: 'Giáo trình Cấu trúc dữ liệu và giải thuật', price: 55000, category: 'Giáo trình', course: 'INT1306', sellerNo: 18, daysAgo: 4 },
  { title: 'Đèn bàn LED chống cận, ba mức sáng', price: 70000, category: 'Đồ điện tử', sellerNo: 19, daysAgo: 3 },
  { title: 'Sách Quản trị logistics, bản in mới', price: 60000, category: 'Giáo trình', course: 'KTE1205', sellerNo: 20, daysAgo: 2 },
  { title: 'Áo khoác mùa đông size M, ít mặc', price: 150000, category: 'Quần áo', sellerNo: 21, daysAgo: 1 },
  { title: 'Giáo trình Nhập môn công nghệ phần mềm, bản cũ kèm sơ đồ UML', price: 45000, category: 'Giáo trình', course: 'INT1340', sellerNo: 3, daysAgo: 0 },
];

interface DemoGroup {
  name: string;
  visibility: GroupVisibility;
  description: string;
  rules?: string;
  /** Số của sinh viên (svN): trưởng nhóm, phó nhóm, thành viên. */
  leaderNo: number;
  deputyNo?: number;
  memberNos: number[];
  /** Đang xin vào, và được mời mà chưa trả lời. */
  requestNos?: number[];
  inviteNos?: number[];
  /** Bài đã lên, cũ trước; bài đầu được ghim. */
  posts: { authorNo: number; topic: Topic; body: string; daysAgo: number }[];
  /** Có thì nhóm bật duyệt bài và các bài này đang chờ. */
  pending?: { authorNo: number; topic: Topic; body: string }[];
  /** Mức thông báo sv1 đã chọn cho nhóm. */
  sv1Notify?: GroupNotifyLevel;
}

/** Số của sinh viên sv1 đã chặn: không cùng lớp, không có bài và không có trong kịch bản dùng thử hay e2e nào. */
export const BLOCKED_BY_SV1 = 115;

/** 4 hội nhóm. sv1 là trưởng nhóm riêng tư, có yêu cầu và bài chờ duyệt; được mời vào nhóm ẩn của sv9. */
export const GROUPS: DemoGroup[] = [
  {
    name: 'Ôn thi Nhập môn công nghệ phần mềm',
    visibility: 'PRIVATE',
    description: 'Nhóm tự học của lớp INT1340: chia nhau tóm tắt chương, giải đề cũ và hẹn học chung ở thư viện.',
    rules: 'Đăng đề thì ghi rõ năm và nguồn.\nKhông đăng bài làm đang trong thời gian thi hay nộp.\nKhông quảng cáo.',
    leaderNo: 1,
    deputyNo: 2,
    memberNos: [3, 4, 5, 6, 8],
    requestNos: [10, 11],
    posts: [
      { authorNo: 1, topic: 'STUDY', body: 'Mọi người đọc nội quy ở thẻ Giới thiệu trước nhé. Lịch học chung: tối thứ ba và thứ năm, 19h, thư viện tầng 2.', daysAgo: 9 },
      { authorNo: 2, topic: 'STUDY', body: 'Mình tóm tắt xong chương mô hình thác nước và mô hình xoắn ốc, tối nay sẽ mang bản in tới.', daysAgo: 6 },
      { authorNo: 4, topic: 'QA', body: 'Phần kiểm thử hộp đen có bạn nào có ví dụ dễ hiểu về phân vùng tương đương không?', daysAgo: 3 },
    ],
    pending: [{ authorNo: 6, topic: 'STUDY', body: 'Mình có bộ câu hỏi trắc nghiệm tự soạn cho chương 3 và 4, xin phép chia sẻ với nhóm.' }],
    sv1Notify: 'ALL',
  },
  {
    name: 'Hội mê bóng đá UTT',
    visibility: 'PUBLIC',
    description: 'Rủ nhau đá bóng cuối tuần, xem bóng và tổ chức giải giao hữu giữa các khoa.',
    leaderNo: 12,
    deputyNo: 13,
    memberNos: [2, 14, 15, 16, 17, 18],
    posts: [
      { authorNo: 12, topic: 'EVENT', body: 'Sân cỏ nhân tạo gần trường đã đặt cố định chiều thứ bảy 16h. Ai đá được thì để lại bình luận trước tối thứ sáu.', daysAgo: 10 },
      { authorNo: 15, topic: 'LIFE', body: 'Đội mình đang thiếu một thủ môn cho trận giao hữu tuần này, ai bắt gôn được không?', daysAgo: 4 },
    ],
  },
  {
    name: 'Góc nhiếp ảnh sinh viên',
    visibility: 'PUBLIC',
    description: 'Khoe ảnh, góp ý cho nhau và rủ đi chụp. Điện thoại hay máy ảnh đều được.',
    rules: 'Ảnh chụp người khác thì phải được người đó đồng ý.',
    leaderNo: 19,
    memberNos: [1, 20, 21, 22],
    sv1Notify: 'OFF',
    posts: [
      { authorNo: 19, topic: 'LIFE', body: 'Chủ đề ảnh tháng này: "Một góc sân trường". Mỗi người một tấm, cuối tháng cả nhóm cùng bình chọn.', daysAgo: 8 },
      { authorNo: 21, topic: 'QA', body: 'Chụp thiếu sáng bằng điện thoại thì mọi người hay chỉnh thế nào cho đỡ nhiễu hạt?', daysAgo: 5 },
    ],
  },
  {
    name: 'Ban tổ chức đêm nhạc khoa',
    visibility: 'SECRET',
    description: 'Nhóm làm việc của ban tổ chức. Chưa công bố chương trình nên đừng chia sẻ ra ngoài.',
    leaderNo: 9,
    memberNos: [5, 7, 13],
    inviteNos: [1],
    posts: [
      { authorNo: 9, topic: 'EVENT', body: 'Phân công: tuần này chốt danh sách tiết mục, tuần sau duyệt chương trình lần một.', daysAgo: 7 },
      { authorNo: 13, topic: 'EVENT', body: 'Phần âm thanh mình đã hỏi được chỗ cho mượn loa và hai micro không dây.', daysAgo: 2 },
    ],
  },
];

export interface DemoCommunityPost {
  kind: CommunityKind;
  side?: CommunitySide;
  title?: string;
  body: string;
  course?: string;
  price?: number;
  payUnit?: PayUnit;
  place?: string;
  /** Mất hoặc nhặt được trước ngày đăng mấy ngày. */
  lostDaysBefore?: number;
  /** Tên tệp trong `seeds/images`. */
  photos?: string[];
  authorNo: number;
  daysAgo: number;
  done?: boolean;
  savedBySv1?: boolean;
}

/** Bài Cộng đồng đủ sáu mục. Mã của bài lấy theo thứ tự trong danh sách, nên bài mới chỉ thêm vào cuối. */
export const COMMUNITY_POSTS: DemoCommunityPost[] = [
  // Bạn học
  { kind: 'STUDY_BUDDY', course: 'INT1306', body: 'Mình tìm 2 bạn ôn Cấu trúc dữ liệu và giải thuật cùng, mỗi tối thứ Ba và thứ Năm ngồi ở thư viện. Mình ổn phần danh sách liên kết, còn cây với đồ thị thì đang yếu, bạn nào mạnh phần đó thì tốt quá.', authorNo: 9, daysAgo: 0.3, savedBySv1: true },
  { kind: 'STUDY_BUDDY', course: 'MAT1101', body: 'Có ai học lại Giải tích 1 kỳ này không? Lập nhóm giải đề cuối kỳ các năm trước với mình, mỗi tuần hai đề rồi chữa cho nhau. Học qua mạng cũng được.', authorNo: 12, daysAgo: 1.4 },
  { kind: 'STUDY_BUDDY', course: 'INT1340', body: 'Nhóm mình làm bài tập lớn Nhập môn công nghệ phần mềm, đề tài quản lý phòng máy, đang có 3 người và cần thêm 1 bạn vẽ sơ đồ, viết tài liệu. Tuần nào cũng họp chiều thứ Bảy ở trường.', authorNo: 1, daysAgo: 2.6 },
  { kind: 'STUDY_BUDDY', body: 'Tìm bạn luyện nói tiếng Anh buổi sáng trước giờ học, khoảng 30 phút ở ghế đá sân trường. Trình độ nào cũng được, miễn là đi đều.', authorNo: 16, daysAgo: 4.2 },
  // Gia sư
  { kind: 'TUTOR', side: 'OFFER', course: 'INT1319', body: 'Mình năm ba, nhận kèm Cơ sở dữ liệu: viết câu truy vấn, chuẩn hóa, vẽ sơ đồ quan hệ. Kèm tại thư viện hoặc qua mạng, buổi đầu học thử không lấy tiền. Học phí thỏa thuận theo số buổi.', authorNo: 10, daysAgo: 0.8, savedBySv1: true },
  { kind: 'TUTOR', side: 'OFFER', course: 'MAT1101', body: 'Nhận dạy Giải tích 1 cho các bạn năm nhất, học theo nhóm 2 đến 4 người cho đỡ tốn. Mình soạn bài tập từ dễ tới khó, buổi nào cũng chữa bài cũ trước.', authorNo: 22, daysAgo: 3.5 },
  { kind: 'TUTOR', side: 'SEEK', course: 'KTE1101', body: 'Mình cần người kèm Kinh tế vi mô khoảng 5 buổi trước kỳ thi, chủ yếu phần co giãn và tối đa hóa lợi nhuận. Rảnh các buổi tối trừ thứ Tư.', authorNo: 14, daysAgo: 1.9 },
  // Phòng trọ
  { kind: 'ROOM', side: 'OFFER', title: 'Phòng khép kín 18 m2 gần trường, có điều hòa', body: 'Phòng tầng 3, có cửa sổ thoáng, sẵn giường, bàn học và điều hòa. Điện nước tính theo công tơ riêng. Mình chuyển đi thực tập nên nhượng lại hợp đồng, cọc một tháng cho chủ nhà, xem phòng rồi hãy cọc.', price: 2600000, place: 'Triều Khúc, Thanh Xuân', photos: ['phong-tro.jpg', 'phong-bep.jpg'], authorNo: 13, daysAgo: 0.5, savedBySv1: true },
  { kind: 'ROOM', side: 'OFFER', title: 'Phòng có bếp riêng, ở được 2 đến 3 người', body: 'Khu bếp tách riêng, có chỗ phơi đồ và chỗ để xe trong nhà. Chủ nhà dễ tính, về muộn báo trước một câu là được. Vào ở được từ đầu tháng sau.', price: 3400000, place: 'Tân Triều, Thanh Trì', photos: ['phong-bep.jpg'], authorNo: 19, daysAgo: 5.1 },
  { kind: 'ROOM', side: 'SEEK', title: 'Cần thuê phòng dưới 2 triệu, đi bộ tới trường được', body: 'Mình ở một mình, chỉ cần sạch sẽ và yên tĩnh để học, không cần điều hòa. Ưu tiên nơi có chỗ để xe đạp. Bạn nào sắp trả phòng thì báo mình với.', price: 2000000, place: 'Quanh Triều Khúc', authorNo: 24, daysAgo: 2.2 },
  // Ở ghép
  { kind: 'ROOMMATE', side: 'OFFER', title: 'Phòng 4 giường tầng còn trống 1 chỗ, nữ', body: 'Phòng mình đang có 3 bạn nữ đều là sinh viên, còn một giường tầng trên. Mọi người ngủ trước 12 giờ, dọn phòng theo lịch mỗi tuần. Tiền điện nước chia đều.', price: 900000, place: 'Phùng Khoang, Nam Từ Liêm', photos: ['o-ghep.jpg'], authorNo: 18, daysAgo: 0.9 },
  { kind: 'ROOMMATE', side: 'OFFER', title: 'Tìm 1 bạn nam ở cùng, phòng đã có đủ đồ', body: 'Bạn cùng phòng mình vừa ra trường nên còn trống một chỗ. Phòng có tủ lạnh, máy giặt dùng chung cả tầng. Mình hay đi làm thêm buổi tối nên phòng khá yên.', price: 1300000, place: 'Triều Khúc, Thanh Xuân', authorNo: 17, daysAgo: 3.1 },
  { kind: 'ROOMMATE', side: 'SEEK', title: 'Nữ năm nhất tìm chỗ ở ghép gần trường', body: 'Mình gọn gàng, không hút thuốc, thỉnh thoảng nấu ăn. Mong ở cùng các bạn nữ trong trường cho tiện đi học chung. Có thể chuyển đến ngay trong tuần.', price: 1200000, place: 'Thanh Xuân hoặc Hà Đông', authorNo: 25, daysAgo: 6.3 },
  // Đồ thất lạc
  { kind: 'LOST_FOUND', side: 'OFFER', title: 'Nhặt được ví da màu nâu ở căng tin', body: 'Mình nhặt được chiếc ví da nâu có khuy cài trên bàn gần cửa sổ. Trong ví có gì mình không ghi ở đây, bạn nào mất thì nhắn mình và tả lại vài thứ bên trong để nhận.', place: 'Căng tin tầng 1', lostDaysBefore: 1, photos: ['vi-da.jpg'], authorNo: 8, daysAgo: 0.4 },
  { kind: 'LOST_FOUND', side: 'SEEK', title: 'Mất chùm chìa khóa có móc hình trái tim', body: 'Chùm có một chìa xe máy và một chìa phòng, móc treo hình trái tim màu cam. Mình đi từ nhà để xe lên giảng đường A2 thì không thấy nữa. Ai nhặt được cho mình xin lại, mình mời nước.', place: 'Nhà để xe hoặc giảng đường A2', lostDaysBefore: 1, photos: ['chia-khoa.jpg'], authorNo: 20, daysAgo: 1.2 },
  { kind: 'LOST_FOUND', side: 'OFFER', title: 'Nhặt được máy tính cầm tay trong phòng A2-301', body: 'Máy để quên ở dãy bàn cuối sau ca thi buổi chiều. Mặt sau có dán một hình nhỏ, bạn nói đúng hình gì thì mình trả.', place: 'Phòng A2-301', lostDaysBefore: 2, authorNo: 11, daysAgo: 4.6 },
  { kind: 'LOST_FOUND', side: 'SEEK', title: 'Để quên ô gấp màu xanh ở thư viện', body: 'Ô gấp ba màu xanh đậm, cán hơi xước. Mình để ở giá gần cửa ra vào. Cảm ơn bạn đã giữ giúp, mình nhận lại được rồi.', place: 'Thư viện', lostDaysBefore: 3, authorNo: 15, daysAgo: 7.4, done: true },
  // Việc làm
  { kind: 'JOB', side: 'OFFER', title: 'Quán cà phê tuyển phục vụ ca tối', body: 'Quán gần trường cần 2 bạn làm ca 18 giờ đến 22 giờ, mỗi tuần ít nhất 3 ca. Chưa biết pha chế thì quán chỉ. Mùa thi đổi ca được, không thu tiền cọc hay tiền đồng phục.', price: 110000, payUnit: 'SHIFT', place: 'Triều Khúc, Thanh Xuân', photos: ['quan-ca-phe.jpg'], authorNo: 21, daysAgo: 0.7 },
  { kind: 'JOB', side: 'OFFER', title: 'Hiệu sách cần người xếp sách cuối tuần', body: 'Việc là nhận sách, dán nhãn và xếp lên kệ, làm sáng thứ Bảy và Chủ nhật. Phù hợp với bạn nào cẩn thận, thích sách. Trả lương ngay cuối buổi.', price: 28000, payUnit: 'HOUR', place: 'Hà Đông', photos: ['sach.jpg'], authorNo: 23, daysAgo: 3.8 },
  { kind: 'JOB', side: 'SEEK', title: 'Tìm việc làm thêm buổi sáng, có xe đạp', body: 'Mình học buổi chiều nên rảnh cả sáng, từng phụ bán hàng một năm. Có xe đạp nên đi giao đồ gần trường cũng được. Mong việc làm lâu dài.', place: 'Thanh Xuân', photos: ['xe-dap.jpg'], authorNo: 26, daysAgo: 2.9 },
  { kind: 'JOB', side: 'OFFER', title: 'Cần 3 bạn phát tờ rơi ngày hội việc làm', body: 'Làm một buổi sáng ở cổng trường, có nước uống và áo mượn. Đã đủ người, cảm ơn các bạn đã nhắn.', price: 150000, payUnit: 'SHIFT', place: 'Cổng trường', authorNo: 5, daysAgo: 8.2, done: true },
];
