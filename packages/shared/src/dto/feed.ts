import type { ReactionKind, Role, Topic } from '../enums';
import type { PageRefDto } from './pages';

export interface PostAuthorDto {
  id: string;
  name: string;
  role: Role;
  avatarUrl: string | null;
}

export interface PostDto {
  id: string;
  author: PostAuthorDto;
  topic: Topic;
  /** Bài đăng thay mặt trang chính thức; null với bài thường. */
  page: PageRefDto | null;
  departmentId: string | null;
  body: string;
  images: { id: string; url: string }[];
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
