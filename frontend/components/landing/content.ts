import {
  Bell,
  CalendarDays,
  CircleQuestionMark,
  FileText,
  FileUp,
  GraduationCap,
  Megaphone,
  MessageCircle,
  Newspaper,
  ShoppingBag,
  Sparkles,
  Users,
} from 'lucide-react';

/** Chữ của trang giới thiệu. Câu nào cũng phải trỏ được tới một màn hình đang có. */

/** `fill`: màu khối. `petals`, `depth`: số cánh và độ sâu cánh của hình khối (1 và 0 là hình tròn). */
export const FEATURES = [
  { name: 'Bảng tin', icon: Newspaper, fill: 'fill-f-pink', petals: 10, depth: 0.05, text: 'cả trường đang nói gì, lọc theo chủ đề bạn quan tâm.' },
  { name: 'Tin nhắn', icon: MessageCircle, fill: 'fill-accent', petals: 1, depth: 0, text: 'nhắn riêng, nhắn nhóm bài tập, nhắn cả lớp.' },
  { name: 'Lớp học', icon: GraduationCap, fill: 'fill-f-blue', petals: 4, depth: 0.06, text: 'thông báo, thành viên, tài liệu và hạn nộp của từng lớp.' },
  { name: 'Tài liệu', icon: FileText, fill: 'fill-f-yellow', petals: 6, depth: 0.075, text: 'xếp theo từng môn, xem đánh giá trước khi tải.' },
  { name: 'Hỏi đáp', icon: CircleQuestionMark, fill: 'fill-f-green', petals: 1, depth: 0, text: 'hỏi bài, ai biết thì trả lời.' },
  { name: 'Trợ lý AI', icon: Sparkles, fill: 'fill-f-violet', petals: 10, depth: 0.05, text: 'hỏi theo môn, câu trả lời có kèm nguồn tài liệu.' },
  { name: 'Lịch', icon: CalendarDays, fill: 'fill-accent', petals: 6, depth: 0.075, text: 'hạn nộp và lịch thi của mọi lớp bạn học ở một chỗ.' },
  { name: 'Chợ', icon: ShoppingBag, fill: 'fill-f-green', petals: 4, depth: 0.06, text: 'đồ cũ sang tay ngay trong trường.' },
  { name: 'Hội nhóm', icon: Users, fill: 'fill-f-pink', petals: 1, depth: 0, text: 'tìm người cùng sở thích, lập nhóm riêng.' },
];

/** `sun`: chỗ của mặt trời trên quãng trời bên phải đồng hồ, từ trái sang phải, trưa thì cao nhất. */
export const DAY = [
  {
    time: '07:00',
    sky: 'bg-sky1',
    sun: 'translate-x-0 translate-y-5',
    title: 'Mở máy là biết hôm nay có gì',
    text: 'Thông báo của lớp và hạn nộp nằm sẵn ở một chỗ. Thầy cô báo đổi phòng lúc nào, bạn nhận được lúc đó.',
  },
  {
    time: '10:15',
    sky: 'bg-sky2',
    sun: 'translate-x-1/4 translate-y-1.5',
    title: 'Hỏi một câu, cả lớp cùng có lời giải',
    text: 'Tài liệu nằm gọn theo từng môn. Chỗ nào chưa hiểu thì hỏi ngay ở mục Hỏi đáp, bạn học và giảng viên đều trả lời được.',
  },
  {
    time: '12:00',
    sky: 'bg-sky3',
    sun: 'translate-x-1/2 translate-y-0',
    title: 'Nghỉ trưa, ghé chợ và hội nhóm',
    text: 'Tìm giáo trình cũ, xem câu lạc bộ sắp làm gì, vào nhóm cùng sở thích. Người mua và người bán nhắn nhau ngay trong ứng dụng.',
  },
  {
    time: '16:30',
    sky: 'bg-sky4',
    sun: 'translate-x-3/4 translate-y-1.5',
    title: 'Chốt việc nhóm trong một khung chat',
    text: 'Mỗi lớp có sẵn nhóm chat riêng. Gửi tệp, ghi âm, bình chọn giờ họp, và biết ai đã xem tin của bạn.',
  },
  {
    time: '21:00',
    sky: 'bg-sky5',
    sun: 'translate-x-full translate-y-5',
    title: 'Ôn bài cùng trợ lý của từng môn',
    text: 'Trợ lý chỉ trả lời từ tài liệu của môn mà bạn được xem, và ghi rõ lấy từ tài liệu nào.',
  },
];

export const ROLES = {
  student: [
    { icon: Bell, title: 'Đỡ lỡ hạn nộp', text: 'Hạn nộp và lịch thi của mọi lớp gom về một lịch, nhắc trước 24 giờ.' },
    { icon: MessageCircle, title: 'Nhắn được cả lớp lẫn thầy cô', text: 'Nhóm chat có sẵn theo lớp học phần, không phải xin số từng người.' },
    { icon: ShoppingBag, title: 'Mua bán, vào nhóm, làm quen', text: 'Chợ sinh viên, câu lạc bộ và hội nhóm đều ở trong trường.' },
  ],
  lecturer: [
    { icon: Megaphone, title: 'Báo một lần, cả lớp nhận', text: 'Đăng thông báo ở lớp học phần, sinh viên của lớp đều nhận được.' },
    { icon: FileUp, title: 'Tài liệu theo đúng môn', text: 'Tải lên một lần, chọn cho lớp hay cả môn xem. Trợ lý của môn trả lời dựa trên tệp PDF và Word.' },
    { icon: CalendarDays, title: 'Đặt hạn, chia nhóm, xem danh sách', text: 'Các việc của lớp nằm trong cùng một trang, mỗi việc một mục.' },
  ],
};
