import type { DeadlineDto, DeadlineKind } from '@utt/shared';
import { z } from 'zod';
import { trimmedText } from '../utils/validation';

const MAX_GROUPS = 50;
const MEMBERS_INVALID = 'Danh sách thành viên không hợp lệ.';
const DATE_INVALID = 'Hạn nộp không hợp lệ.';

export const groupsSchema = z
  .array(
    z.object({
      name: trimmedText(
        {
          invalid: 'Tên nhóm không hợp lệ.',
          empty: 'Tên nhóm không được để trống.',
          tooLong: 'Tên nhóm dài tối đa 100 ký tự.',
        },
        100,
      ),
      userIds: z
        .array(z.string({ error: MEMBERS_INVALID }), { error: MEMBERS_INVALID })
        .min(1, 'Mỗi nhóm cần ít nhất một thành viên.'),
    }),
    { error: 'Danh sách nhóm không hợp lệ.' },
  )
  .min(1, 'Cần có ít nhất một nhóm.')
  .max(MAX_GROUPS, `Tối đa ${MAX_GROUPS} nhóm mỗi lần.`);

export const deadlineSchema = z.object({
  title: trimmedText(
    { invalid: 'Cần có tiêu đề.', empty: 'Tiêu đề không được để trống.', tooLong: 'Tiêu đề dài tối đa 200 ký tự.' },
    200,
  ),
  kind: z.enum(['SUBMISSION', 'EXAM'], { error: 'Loại phải là SUBMISSION hoặc EXAM.' }),
  dueAt: z
    .union([z.date(), z.string()], { error: DATE_INVALID })
    .transform((v) => new Date(v))
    .refine((d) => !Number.isNaN(d.getTime()), DATE_INVALID),
});
export type CreateDeadlineInput = z.input<typeof deadlineSchema>;

export const DEADLINE_INCLUDE = { section: { select: { code: true, course: { select: { name: true } } } } } as const;
type DeadlineRow = {
  id: string;
  sectionId: string;
  title: string;
  kind: DeadlineKind;
  dueAt: Date;
  section: { code: string; course: { name: string } };
};

export const toDeadlineDto = (d: DeadlineRow): DeadlineDto => ({
  id: d.id,
  sectionId: d.sectionId,
  title: d.title,
  kind: d.kind,
  dueAt: d.dueAt.toISOString(),
  courseName: d.section.course.name,
  sectionCode: d.section.code,
});
