import { Injectable } from '@nestjs/common';
import { REACTION_EMOJI, type ReactionDto, type ReactionKind } from '@utt/shared';
import { PrismaService } from '../../config/prisma.service';
import { reactionSchema } from '../../models/feed.model';
import { parseInput } from '../../utils/validation';
import { PostsService } from './posts.service';

/** Cảm xúc với bài viết: mỗi người một cảm xúc cho mỗi bài. */
@Injectable()
export class ReactionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly posts: PostsService,
  ) {}

  /** Thả hoặc đổi cảm xúc (mặc định Thích). */
  async react(userId: string, postId: string, input: unknown = 'LIKE'): Promise<ReactionDto> {
    const kind = parseInput(reactionSchema, input ?? 'LIKE');
    await this.posts.requireInteractive(userId, postId);
    await this.prisma.reaction.upsert({
      where: { postId_userId: { postId, userId } },
      update: { kind },
      create: { postId, userId, kind },
    });
    const action =
      kind === 'LIKE' ? 'đã thích bài viết của bạn' : `đã bày tỏ cảm xúc ${REACTION_EMOJI[kind]} về bài viết của bạn`;
    await this.posts.notifyAuthor(userId, postId, 'post.reacted', { title: (name) => `${name} ${action}`, once: true });
    return this.stateOf(userId, postId);
  }

  async unreact(userId: string, postId: string): Promise<ReactionDto> {
    await this.posts.requireInteractive(userId, postId);
    await this.prisma.reaction.deleteMany({ where: { postId, userId } });
    return this.stateOf(userId, postId);
  }

  private async stateOf(userId: string, postId: string): Promise<ReactionDto> {
    const [reactionCount, mine, top] = await Promise.all([
      this.prisma.reaction.count({ where: { postId } }),
      this.prisma.reaction.findUnique({ where: { postId_userId: { postId, userId } }, select: { kind: true } }),
      this.posts.topReactions([postId]),
    ]);
    const myReaction = (mine?.kind as ReactionKind | undefined) ?? null;
    return { reactionCount, reactedByMe: !!myReaction, myReaction, topReactions: top.get(postId) ?? [] };
  }
}
