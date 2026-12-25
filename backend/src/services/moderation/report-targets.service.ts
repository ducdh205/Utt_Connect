import { Inject, Injectable } from '@nestjs/common';
import { communityReportType, type ReportTargetPreview, type ReportTargetType } from '@utt/shared';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import { communityInclude, toPhotoDtos } from '../../models/community.model';
import { visibleListing } from '../../models/market.model';
import { conflict, notFound } from '../../utils/errors';
import { excerpt } from '../../utils/text';
import { ChatAccessService } from '../chat/chat-access.service';
import { MessageActionsService } from '../chat/message-actions.service';
import { CommunityAccessService } from '../community/community-access.service';
import { DocumentsService } from '../documents/documents.service';
import { GroupAccessService } from '../groups/group-access.service';
import { CourseAccessService } from '../learning/course-access.service';
import { UsersService } from '../users/users.service';

/** Việc đã làm với nội dung, để ghi nhật ký. */
interface AuditEntry {
  action: string;
  targetType: string;
}

/** Một loại nội dung báo cáo được: ai thấy nó, tóm tắt cho người kiểm duyệt, và cách ẩn / bỏ ẩn (nếu làm được). */
export interface ReportTarget {
  canSee(userId: string, id: string): Promise<boolean>;
  preview(id: string): Promise<ReportTargetPreview | null>;
  hide?(actorId: string, id: string): Promise<AuditEntry>;
  unhide?(actorId: string, id: string): Promise<AuditEntry>;
  /** Tác giả không báo cáo được nội dung của mình. */
  refusesOwn?: boolean;
}

interface Content {
  authorId: string;
  summary: string;
  hidden: boolean;
  /** Nội dung cha đã ẩn (câu hỏi của câu trả lời này): không ai thấy, dù bản thân nó chưa bị ẩn. */
  parentHidden?: boolean;
  photos?: ReportTargetPreview['photos'];
  /** Hỏi đáp, kinh nghiệm môn: phải đọc được bài của những người này ở môn đó. */
  course?: { id: string; authorIds: string[] };
}

/** Mô tả một loại nội dung ẩn mềm bằng cột hiddenAt. */
interface SoftHidden {
  /** Tên trong nhật ký: `post` cho hành động `post.hide`, `Post` cho loại đối tượng. */
  name: string;
  targetType: string;
  find(id: string): Promise<Content | null>;
  update(args: { where: { id: string; hiddenAt?: null }; data: { hiddenAt: Date | null } }): Promise<unknown>;
  /** Điều kiện xem riêng của loại này, ngoài việc chưa bị ẩn. */
  visibleTo?(userId: string, id: string): Promise<boolean>;
  /** Tác giả xóa hẳn được: ẩn một nội dung không còn nữa thì coi như xong. */
  mayBeGone?: boolean;
  refusesOwn?: boolean;
}

/** Mọi loại nội dung báo cáo được. Thêm loại mới thì thêm một mục vào `targets`. */
@Injectable()
export class ReportTargetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly access: ChatAccessService,
    private readonly messageActions: MessageActionsService,
    private readonly documents: DocumentsService,
    private readonly groups: GroupAccessService,
    private readonly community: CommunityAccessService,
    private readonly courses: CourseAccessService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  of(type: string): ReportTarget {
    return this.targets[type as ReportTargetType];
  }

  private readonly targets: Record<ReportTargetType, ReportTarget> = {
    POST: this.softHidden({
      name: 'post',
      targetType: 'Post',
      find: async (id) => {
        const post = await this.prisma.post.findUnique({ where: { id } });
        return post && { authorId: post.authorId, summary: excerpt(post.body), hidden: !!post.hiddenAt };
      },
      visibleTo: (userId, id) => this.groups.canSeePost(userId, id),
      update: (args) => this.prisma.post.updateMany(args),
    }),

    COMMENT: this.softHidden({
      name: 'comment',
      targetType: 'Comment',
      find: async (id) => {
        const comment = await this.prisma.comment.findUnique({ where: { id }, include: { post: true } });
        return (
          comment && {
            authorId: comment.authorId,
            summary: excerpt(comment.body),
            hidden: !!(comment.hiddenAt ?? comment.post.hiddenAt),
          }
        );
      },
      visibleTo: (userId, id) => this.groups.canSeeComment(userId, id),
      update: (args) => this.prisma.comment.updateMany(args),
    }),

    QUESTION: this.softHidden({
      name: 'question',
      targetType: 'Question',
      find: async (id) => {
        const question = await this.prisma.question.findUnique({ where: { id } });
        return (
          question && {
            authorId: question.authorId,
            summary: excerpt(`${question.title}: ${question.body}`),
            hidden: !!question.hiddenAt,
            course: { id: question.courseId, authorIds: [question.authorId] },
          }
        );
      },
      update: (args) => this.prisma.question.updateMany(args),
    }),

    ANSWER: this.softHidden({
      name: 'answer',
      targetType: 'Answer',
      find: async (id) => {
        const answer = await this.prisma.answer.findUnique({ where: { id }, include: { question: true } });
        return (
          answer && {
            authorId: answer.authorId,
            summary: excerpt(answer.body),
            hidden: !!answer.hiddenAt,
            parentHidden: !!answer.question.hiddenAt,
            course: { id: answer.question.courseId, authorIds: [answer.authorId, answer.question.authorId] },
          }
        );
      },
      update: (args) => this.prisma.answer.updateMany(args),
    }),

    COURSE_REVIEW: this.softHidden({
      name: 'course_review',
      targetType: 'CourseReview',
      mayBeGone: true,
      find: async (id) => {
        const review = await this.prisma.courseReview.findUnique({ where: { id } });
        return (
          review && {
            authorId: review.userId,
            summary: excerpt(review.body),
            hidden: !!review.hiddenAt,
            course: { id: review.courseId, authorIds: [review.userId] },
          }
        );
      },
      update: (args) => this.prisma.courseReview.updateMany(args),
    }),

    LISTING: this.softHidden({
      name: 'listing',
      targetType: 'Listing',
      find: async (id) => {
        const listing = await this.prisma.listing.findUnique({ where: { id } });
        return listing && { authorId: listing.sellerId, summary: listing.title, hidden: !!listing.hiddenAt };
      },
      visibleTo: async (userId, id) =>
        (await this.prisma.listing.count({ where: { id, ...visibleListing(userId) } })) > 0,
      update: (args) => this.prisma.listing.updateMany(args),
    }),

    STUDY_POST: this.communityPost('STUDY_POST'),
    CLASSIFIED: this.communityPost('CLASSIFIED'),

    GROUP: this.softHidden({
      name: 'group',
      targetType: 'SocialGroup',
      // Trưởng nhóm tự giải tán được: ẩn một nhóm không còn nữa thì coi như xong.
      mayBeGone: true,
      find: async (id) => {
        const group = await this.prisma.socialGroup.findUnique({
          where: { id },
          include: { members: { where: { role: 'LEADER' }, select: { userId: true } } },
        });
        return (
          group && {
            authorId: group.members[0]?.userId ?? '',
            summary: excerpt([group.name, group.description].filter(Boolean).join(': ')),
            hidden: !!group.hiddenAt,
          }
        );
      },
      visibleTo: async (userId, id) => !!(await this.groups.findGroup(userId, id)),
      update: (args) => this.prisma.socialGroup.updateMany(args),
    }),

    MESSAGE: {
      // Người báo cáo phải đọc được hội thoại chứa tin đó; ngoài ra coi như không thấy.
      canSee: async (userId, id) => {
        const message = await this.prisma.message.findFirst({ where: { id, hiddenAt: null } });
        return !!message && this.access.canRead(userId, message.conversationId);
      },
      preview: async (id) => {
        const message = await this.prisma.message.findUnique({
          where: { id },
          include: { _count: { select: { attachments: true } } },
        });
        if (!message) return null;
        const text = message.body || (message._count.attachments > 0 ? '[Tệp đính kèm]' : '');
        return { summary: excerpt(text), hidden: !!message.hiddenAt, ...(await this.authorOf(message.senderId)) };
      },
      hide: async (_actorId, id) => {
        await this.messageActions.hideMessage(id);
        return { action: 'message.hide', targetType: 'Message' };
      },
      unhide: async (_actorId, id) => {
        await this.messageActions.unhideMessage(id);
        return { action: 'message.unhide', targetType: 'Message' };
      },
    },

    USER: {
      // Báo cáo người dùng không phụ thuộc quyền xem hồ sơ hay việc đã chặn: người quấy rối thường đặt hồ sơ riêng tư,
      // và người bị quấy rối thường chặn trước rồi mới báo. Chỉ cần tài khoản tồn tại.
      canSee: async (_userId, id) => !!(await this.users.findById(id)),
      preview: async (id) => {
        const user = await this.users.findById(id);
        return user && { summary: user.name, authorId: user.id, authorName: user.name };
      },
    },

    DOCUMENT: {
      canSee: (userId, id) => this.documents.canReadDocument(userId, id),
      preview: async (id) => {
        const doc = await this.prisma.document.findUnique({ where: { id } });
        return doc && { summary: doc.title, hidden: !!doc.removedAt, ...(await this.authorOf(doc.uploaderId)) };
      },
      hide: async (actorId, id) => {
        if (await this.prisma.document.count({ where: { id, removedAt: null } }))
          await this.documents.removeDocument(actorId, id);
        return { action: 'document.remove', targetType: 'Document' };
      },
    },
  };

  /** Bài Cộng đồng nằm chung một bảng, mỗi mục chỉ nhận đúng một loại báo cáo. */
  private communityPost(type: 'STUDY_POST' | 'CLASSIFIED'): ReportTarget {
    return this.softHidden({
      name: 'community_post',
      targetType: 'CommunityPost',
      refusesOwn: true,
      find: async (id) => {
        const post = await this.prisma.communityPost.findUnique({ where: { id }, include: communityInclude });
        if (!post || communityReportType(post.kind) !== type) return null;
        const heading = [post.title, post.place].filter(Boolean).join(', ');
        const summary = [heading, excerpt(post.body)].filter(Boolean).join(': ');
        return { authorId: post.authorId, summary, hidden: !!post.hiddenAt, photos: toPhotoDtos(post) };
      },
      visibleTo: async (userId, id) => !!(await this.community.find(userId, id)),
      update: async ({ where, data }) => {
        if (data.hiddenAt) return this.prisma.communityPost.updateMany({ where, data });
        const { count } = await this.prisma.communityPost.updateMany({ where: { ...where, deletedAt: null }, data });
        if (!count) throw conflict('Tác giả đã xóa bài này nên không bỏ ẩn được.');
      },
    });
  }

  private softHidden(options: SoftHidden): ReportTarget {
    const { name, targetType, find, update, visibleTo, mayBeGone, refusesOwn } = options;
    return {
      refusesOwn,
      canSee: async (userId, id) => {
        const content = await find(id);
        if (!content || content.hidden || content.parentHidden) return false;
        const { course } = content;
        if (course && !(await this.courses.canRead(userId, course.id, course.authorIds))) return false;
        return !visibleTo || visibleTo(userId, id);
      },
      preview: async (id) => {
        const content = await find(id);
        if (!content) return null;
        const { summary, hidden, photos, authorId } = content;
        return { summary, hidden, photos, ...(await this.authorOf(authorId)) };
      },
      hide: async (actorId, id) => {
        await this.users.assertStaff(actorId, 'Bạn không có quyền ẩn nội dung này.');
        if (!mayBeGone && !(await find(id))) throw notFound('Không tìm thấy nội dung này.');
        await update({ where: { id, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
        return { action: `${name}.hide`, targetType };
      },
      unhide: async (actorId, id) => {
        await this.users.assertStaff(actorId, 'Bạn không có quyền bỏ ẩn nội dung này.');
        await update({ where: { id }, data: { hiddenAt: null } });
        return { action: `${name}.unhide`, targetType };
      },
    };
  }

  private async authorOf(authorId: string) {
    return { authorId, authorName: (await this.users.findById(authorId))?.name ?? null };
  }
}
