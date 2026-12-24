import { FORWARD_TARGETS_MAX } from '@utt/shared';
import { z } from 'zod';
import type { Attachment, Message } from '../generated/prisma/client';
import { trimmedText } from '../utils/validation';

const MESSAGE_INVALID = 'Tin nhắn không hợp lệ.';
const VOTE_INVALID = 'Cần có optionIndex là số nguyên.';

export const sendMessageSchema = z.object({
  conversationId: z.string({ error: MESSAGE_INVALID }).min(1, MESSAGE_INVALID),
  clientId: z.string({ error: MESSAGE_INVALID }).min(1, 'Thiếu mã tin nhắn phía máy khách.').max(100, MESSAGE_INVALID),
  body: z.string({ error: MESSAGE_INVALID }).max(4000, 'Tin nhắn dài tối đa 4000 ký tự.'),
  replyToId: z.string({ error: MESSAGE_INVALID }).min(1).nullish(),
  attachmentIds: z
    .array(z.string({ error: MESSAGE_INVALID }), { error: MESSAGE_INVALID })
    .max(10, 'Mỗi tin đính kèm tối đa 10 tệp.')
    .optional(),
});
export type SendMessageInput = z.input<typeof sendMessageSchema>;

export const forwardSchema = z
  .array(z.string({ error: MESSAGE_INVALID }).min(1, MESSAGE_INVALID), { error: 'Chọn hội thoại để chuyển tiếp.' })
  .min(1, 'Chọn ít nhất một hội thoại để chuyển tiếp.')
  .max(FORWARD_TARGETS_MAX, `Mỗi lần chuyển tiếp tối đa ${FORWARD_TARGETS_MAX} hội thoại.`);

export const directSchema = z.object({ userId: z.string({ error: 'Thiếu người nhận.' }).min(1, 'Thiếu người nhận.') });
export const pinSchema = z.object({ pinned: z.boolean({ error: 'Cần có pinned (true/false).' }) });

export const pollSchema = z.object({
  question: trimmedText(
    {
      invalid: 'Cần có câu hỏi bình chọn.',
      empty: 'Câu hỏi không được để trống.',
      tooLong: 'Câu hỏi dài tối đa 200 ký tự.',
    },
    200,
  ),
  options: z
    .array(
      trimmedText(
        {
          invalid: 'Lựa chọn không hợp lệ.',
          empty: 'Lựa chọn không được để trống.',
          tooLong: 'Mỗi lựa chọn dài tối đa 100 ký tự.',
        },
        100,
      ),
      {
        error: 'Cần có danh sách lựa chọn.',
      },
    )
    .min(2, 'Bình chọn cần ít nhất 2 lựa chọn.')
    .max(10, 'Bình chọn có tối đa 10 lựa chọn.')
    .refine((o) => new Set(o).size === o.length, 'Các lựa chọn không được trùng nhau.'),
});
export type CreatePollInput = z.input<typeof pollSchema>;
export const voteSchema = z.object({ optionIndex: z.number({ error: VOTE_INVALID }).int(VOTE_INVALID) });

export const WITH_ATTACHMENTS = { attachments: true } as const;
export type MessageRow = Message & { attachments: Attachment[] };

/** Điều kiện của tệp vừa tải lên, chưa gắn vào tin nhắn, bài đăng, tin bán, bài Cộng đồng, hồ sơ hay hội nhóm nào. */
export const UNUSED_ATTACHMENT = {
  messageId: null,
  postId: null,
  listingId: null,
  profileUserId: null,
  coverGroupId: null,
  communityPostId: null,
};

/** Loại tệp được dùng làm ảnh (bài đăng, tin bán, hồ sơ). */
export const PHOTO_MIMES = ['image/png', 'image/jpeg'];
