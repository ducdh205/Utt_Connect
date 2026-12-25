import type { ReactionKind, Role, Topic } from '../enums';
import type { SocialGroupRefDto } from './groups';
import type { PageRefDto } from './pages';

export interface PostAuthorDto {
  id: string;
  name: string;
  role: Role;
  avatarUrl: string | null;
}

export interface PostImageDto {
  id: string;
  url: string;
  /** Kích thước hiển thị (điểm ảnh); null nếu không đọc được hoặc ảnh tải lên trước khi có thông tin này. */
  width: number | null;
  height: number | null;
}

/** Phần sửa được của một bài. */
export interface PostContent {
  topic: Topic;
  body: string;
}

export interface PostDto {
  id: string;
  author: PostAuthorDto;
  /** Bài của trang mà người đăng chặn nhau với người xem: `author` chỉ còn mã và tên của trang. */
  authorHidden: boolean;
  topic: Topic;
  /** Bài đăng thay mặt trang chính thức; null với bài thường. */
  page: PageRefDto | null;
  /** Bài trong hội nhóm; null với bài thường. */
  group: SocialGroupRefDto | null;
  departmentId: string | null;
  body: string;
  images: PostImageDto[];
  reactionCount: number;
  commentCount: number;
  reactedByMe: boolean;
  /** Cảm xúc mình đã thả; null nếu chưa. */
  myReaction: ReactionKind | null;
  /** Tối đa 3 loại cảm xúc nhiều nhất, nhiều trước. */
  topReactions: ReactionKind[];
  createdAt: string;
  /** Lần sửa gần nhất; null nếu chưa sửa. */
  editedAt: string | null;
  /** Được ghim ở đầu nhóm. */
  pinnedAt: string | null;
  /** Đang chờ trưởng hoặc phó nhóm duyệt. */
  pending: boolean;
  /** Bản sửa đang chờ duyệt của bài đã lên. Chỉ người viết và trưởng, phó nhóm nhận được; người khác luôn là null. */
  pendingEdit: PostContent | null;
  /** Người xem là tác giả, và nếu sửa bài lúc này thì bản sửa phải chờ duyệt. */
  editNeedsApproval: boolean;
  /** Bình luận và thả cảm xúc được (bài trong nhóm: chỉ thành viên). */
  canInteract: boolean;
  /** Người xem là trưởng hoặc phó nhóm của bài này: ghim và xóa được. */
  canModerate: boolean;
}

/** Số bài mới hơn bài đang ở đầu danh sách; đếm tối đa 100. */
export interface NewPostCountDto {
  count: number;
}

export interface CommentDto {
  id: string;
  postId: string;
  author: PostAuthorDto;
  body: string;
  createdAt: string;
}

export interface ReactionDto {
  reactionCount: number;
  reactedByMe: boolean;
  myReaction: ReactionKind | null;
  topReactions: ReactionKind[];
}

export const POST_BODY_MAX = 5000;
export const COMMENT_BODY_MAX = 2000;
export const POST_IMAGES_MAX = 4;
