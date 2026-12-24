import { REPORT_REASON_MAX, REPORT_TARGET_TYPES, RESTRICTION_FEATURES } from '@utt/shared';
import { z } from 'zod';
import { isStorable } from '../utils/validation';

const TARGET_MISSING = 'Thiếu mã nội dung cần báo cáo.';

export const reportSchema = z.object({
  targetType: z.enum(REPORT_TARGET_TYPES, { error: 'Loại nội dung báo cáo không hợp lệ.' }),
  targetId: z
    .string({ error: TARGET_MISSING })
    .min(1, TARGET_MISSING)
    .max(100)
    .refine(isStorable, 'Mã nội dung không hợp lệ.'),
  reason: z
    .string({ error: 'Lý do báo cáo không hợp lệ.' })
    .trim()
    .min(1, 'Hãy nhập lý do báo cáo.')
    .max(REPORT_REASON_MAX, `Lý do báo cáo tối đa ${REPORT_REASON_MAX} ký tự.`)
    .refine(isStorable, 'Lý do báo cáo có ký tự không hợp lệ.'),
});
export const reportStatusSchema = z.enum(['OPEN', 'RESOLVED', 'DISMISSED'], { error: 'Trạng thái không hợp lệ.' });

export const RESTRICT_DURATION_HOURS = [1, 24, 72, 168, 720];
export const restrictSchema = z.object({
  feature: z.enum(RESTRICTION_FEATURES, { error: 'Tính năng bị hạn chế không hợp lệ.' }),
  until: z.coerce.date({ error: 'Thời điểm hết hạn không hợp lệ.' }),
});

/** Thời hạn hạn chế: `durationHours` tính từ giờ máy chủ, hoặc `until` tuyệt đối. */
export interface RestrictInput {
  feature?: unknown;
  until?: unknown;
  durationHours?: unknown;
}
