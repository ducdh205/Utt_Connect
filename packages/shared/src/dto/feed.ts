import type { Role, Topic } from '../enums';

export interface PostAuthorDto {
  id: string;
  name: string;
  role: Role;
}

export interface PostDto {
  id: string;
  author: PostAuthorDto;
  topic: Topic;
  departmentId: string | null;
  body: string;
  images: { id: string; url: string }[];
  reactionCount: number;
  commentCount: number;
  reactedByMe: boolean;
  createdAt: string;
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
}

export const POST_BODY_MAX = 5000;
export const COMMENT_BODY_MAX = 2000;
export const POST_IMAGES_MAX = 4;
